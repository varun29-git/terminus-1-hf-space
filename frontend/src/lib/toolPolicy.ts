/**
 * Deterministic per-turn tool gating for the hosted Terminus 1 demo.
 *
 * The 1.57B model calls any tool that is present in the request, even for
 * poems, summaries, translations, or general knowledge. llama.cpp ignores
 * `tool_choice: "none"` for this chat template (it leaks raw `<tool_call>`
 * markup into the answer instead of suppressing the call), so the only
 * reliable control is to omit tools from the request when the user did not
 * ask for an action.
 *
 * This module decides which tools are relevant to the latest user message.
 * It is intentionally conservative: when in doubt, send no tools and let the
 * model answer directly in the user's language.
 */

export type GateableTool =
  | 'calculate'
  | 'connector'
  | 'run_python'
  | 'web_lookup'
  | 'workspace'
  | 'search_docs';

export interface ToolGateContext {
  hasDocs: boolean;
  isOffline: boolean;
}

/** Hard cap on parallel tool calls per assistant turn. */
export const MAX_PARALLEL_TOOL_CALLS = 3;

const URL_RE = /https?:\/\/[^\s<>"']+/i;

const MATH_EXPR_RE =
  /(?:^|[\s(=:])[-+]?\d[\d,.]*\s*(?:[+\-*/^%×÷]|\bplus\b|\bminus\b|\btimes\b|\bdivided by\b)\s*[-+(]?\d/i;
// Function calls, constants, exponentiation, and parenthesised arithmetic are
// math even when the plain operator regex cannot see two adjacent numbers.
const MATH_FUNC_RE =
  /\b(?:sin|cos|tan|asin|acos|atan|sqrt|cbrt|log|ln|log10|log2|exp|abs|pow|round|floor|ceil|min|max|sum|avg|emi|compound)\s*\(/i;
const MATH_CONST_RE = /\b(?:pi|tau)\b/i;
const MATH_POW_RE = /\d\s*(?:\*\*|\^)\s*\d/;
const MATH_PAREN_RE = /\d\s*[+\-*/^%]\s*\(|\)\s*[+\-*/^%]\s*\d/;
const PERCENT_RE = /\b\d[\d,.]*\s*(?:%|percent)(?!\w)|\bpercent(?:age)?\b/i;
const MATH_WORD_RE =
  /\b(calculate|compute|sum of|total|subtract|multiply|divide|average|sqrt|square root|gst|discount|emi|compound interest|simple interest|convert|conversion|how much is|how many)\b/i;
const CURRENCY_RE =
  /(?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*\d|\d[\d,.]*\s*(?:₹|rs\.?|inr|rupees?|dollars?|euros?)/i;

const RUN_CODE_RE =
  /\b(run|execute|eval|evaluate|try out|test)\b[\s\S]{0,60}\b(python|code|script|program|snippet|cell|notebook)\b|\bpython\b[\s\S]{0,24}\b(run|execute)\b|\b(run|execute)\s+(this|the following|my|that)\b/i;

const WORKSPACE_RE =
  /\b(workspace|artifact|file|files|folder|csv|markdown|spreadsheet|sheet|checklist|download|export)\b|\b(save|store|append|write to|create a file|make a file|save as)\b|\.(?:md|csv|html|htm|txt|json)\b/i;
const BUILD_ARTIFACT_RE =
  /\b(create|make|build|design|generate|code|write)\b[\s\S]{0,40}\b(website|web page|webpage|dashboard|landing page|html page|html file|single-file app|web app)\b/i;

const CONNECTOR_RE =
  /\b(calendar|schedule|meeting|meetings|appointment|gmail|email|emails|inbox|tasks?|to-?do|remind(?:er|ers)?|weather|forecast|timer|countdown|alarm|google maps|maps|directions|navigate|nearby|whatsapp|upi|payment)\b/i;

const REQUESTY_RE =
  /\b(my|me|i|we|our|check|show|list|find|get|add|create|set|send|open|read|search|remind|schedule|draft|what(?:'s| is)|when is|how about|tell me|give me|book|plan)\b/i;

const WEB_RE =
  /\b(news|latest|today|tonight|right now|live|recent|recently|price|stock|score|who won|search|look up|lookup|google|browse|url|link)\b/i;
const EXPLICIT_WEB_RE =
  /\b(search|look up|lookup|google|browse|news|latest|who won|price of|stock price)\b/i;

const DOCS_RE =
  /\b(document|documents|pdf|pdfs|attachment|attachments|attached|paper|papers)\b/i;

// Script-specific action words. These are specific enough that a match is a
// reliable signal, so they do not need an English request verb nearby.
const INDIC_CONNECTOR_RE =
  /(मौसम|कैलेंडर|ईमेल|जीमेल|टाइमर|अलार्म|नक्शा|मैप|व्हाट्सएप|भुगतान|याद दिला|शेड्यूल|வானிலை|நாட்காட்டி|மின்னஞ்சல்|நினைவூட்டு|டைமர்|வரைபடம்|வாட்ஸ்அப்|వాతావరణం|క్యాలెండర్|ఇమెయిల్|గుర్తు చేయి|আবহাওয়া|ক্যালেন্ডার|ইমেল|মনে করিয়ে|हवामान|कॅलेंडर|ಹವಾಮಾನ|ಕ್ಯಾಲೆಂಡರ್|ಇಮೇಲ್|കാലാവസ്ഥ|കലണ്ടർ|ഇമെയിൽ|હવામાન|કેલેન્ડર|ਈਮੇਲ|ਮੌਸਮ|ਕੈਲੰਡਰ)/i;

const INDIC_WORKSPACE_RE =
  /(सहेज|सेव कर|फ़ाइल|फाइल|சேமி|கோப்பு|సేవ్|ఫైల్|সংরক্ষণ|ফাইল|जतन|ಉಳಿಸು|ಫೈಲ್|സേവ്|ഫയൽ|સાચવો|ફાઇલ|ਸੰਭਾਲ|ਫਾਈਲ)/i;

const INDIC_MATH_RE =
  /(गणना|हिसाब|கணக்கிடு|లెక్కించు|হিসাব|मोजणी|ಲೆಕ್ಕ|കണക്കാക്കുക|ગણતરી|ਗਿਣਤੀ)/i;

const INDIC_WEB_RE =
  /(खोज|तलाश|தேடு|వెతుకు|খোঁজ|शोध|ಹುಡುಕು|തിരയുക|શોધ|ਖੋਜ)/i;

/**
 * Returns the subset of `available` tools that the latest user message
 * actually needs. An empty array means "send no tools at all".
 */
export function selectToolsForTurn(
  userText: string,
  available: readonly string[],
  ctx: ToolGateContext,
): GateableTool[] {
  const text = userText.trim();
  if (!text) return [];

  const has = (name: GateableTool) => available.includes(name);
  const selected = new Set<GateableTool>();

  const wantsUrl = URL_RE.test(text);
  const wantsRunCode = RUN_CODE_RE.test(text);
  const wantsConnector =
    (CONNECTOR_RE.test(text) && REQUESTY_RE.test(text)) || INDIC_CONNECTOR_RE.test(text);
  const wantsMath =
    MATH_EXPR_RE.test(text) ||
    MATH_FUNC_RE.test(text) ||
    (MATH_CONST_RE.test(text) && /[+\-*/^%×÷]/.test(text)) ||
    MATH_POW_RE.test(text) ||
    MATH_PAREN_RE.test(text) ||
    PERCENT_RE.test(text) ||
    MATH_WORD_RE.test(text) ||
    CURRENCY_RE.test(text) ||
    INDIC_MATH_RE.test(text);
  const wantsWorkspace =
    WORKSPACE_RE.test(text) || BUILD_ARTIFACT_RE.test(text) || INDIC_WORKSPACE_RE.test(text);
  const explicitWeb = EXPLICIT_WEB_RE.test(text) || INDIC_WEB_RE.test(text);
  const wantsWeb = wantsUrl || explicitWeb || (!wantsConnector && WEB_RE.test(text));

  if (wantsUrl && has('web_lookup')) selected.add('web_lookup');
  if (wantsRunCode && has('run_python')) selected.add('run_python');
  if (wantsConnector && has('connector')) selected.add('connector');
  // Code execution already covers arithmetic, so do not also offer the calculator.
  if (wantsMath && !wantsRunCode && has('calculate')) selected.add('calculate');
  if (wantsWorkspace && has('workspace')) selected.add('workspace');
  if (wantsWeb && has('web_lookup')) selected.add('web_lookup');
  if (ctx.hasDocs && DOCS_RE.test(text) && has('search_docs')) selected.add('search_docs');

  if (ctx.isOffline) selected.delete('web_lookup');

  return [...selected];
}
