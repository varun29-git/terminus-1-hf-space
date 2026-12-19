import type { GuideContent } from '@/lib/guide/guideTypes';

export const GUIDE_EN: GuideContent = {
  code: 'en',
  dir: 'ltr',
  guideName: "Hitchhiker's Guide to Compact",
  tagline: 'A field manual for Compact Intelligence and the Terminus 1 web demo.',
  epigraph: "DON'T PANIC",
  labels: {
    backToChat: 'Back to Chat',
    languageLabel: 'Language',
    searchPlaceholder: 'Search instructions, connectors, or prompts…',
    allChapters: 'All Sections',
    saveToWorkspace: 'Save to Workspace',
    savedToWorkspace: 'Saved to Workspace',
    tryPrompt: 'Try Prompt',
    autoBadge: 'Auto-run',
    confirmBadge: 'Confirm Gate',
    capabilityCol: 'Action / Service',
    gateCol: 'Safety Mode',
    behaviorCol: 'What Happens',
    noMatches: 'No sections match that search. Try clearing the filter or switching chapters.',
    loadingLocale: 'Loading guide language…',
    footerNote: 'Bundled locally for 100% offline access on Mac and Android.',
  },
  chapters: [
    {
      id: 'overview',
      navLabel: '1. Philosophy & Architecture',
      title: '1. Welcome to Compact — Your Pocket Co-Worker',
      summary:
        'The web demo runs Terminus 1 on a hosted GPU. Calculator, document indexing, and Workspace files run in your browser. Relevant conversation text and document excerpts are sent to the model. External services require your own connection.',
      callout:
        'The model can call browser tools for calculations and files. External actions require the connection and confirmation configured in Settings.',
      sections: [
        {
          heading: 'Local Intelligence First',
          body: 'Everything starts inside the Composer with Terminus 1 selected by default:',
          bullets: [
            'Instant Mode (default): Thinking is toggled OFF (`reasoning_effort: none`) so tool routing and short replies stream at peak speed.',
            'Thinking Mode: Tap the Thinking pill before complex analysis, multi-step synthesis, or tricky debugging to inspect the model’s reasoning chain.',
            'Exact Computation (<1 ms): Financial GST/EMI taxes, percentages, and unit conversions route automatically to the deterministic local calculator instead of guessing arithmetic.',
          ],
        },
        {
          heading: 'Split-Prefix Capability Bus',
          bullets: [
            'Five uniform tools cover the entire workspace: workspace, calculate, web_lookup, connector, and PDF-only search_docs.',
            'Oversized emails automatically archive full text to Workspace (`emails/*.md`) while keeping only high-signal summaries inside the 4,096-token window.',
          ],
        },
      ],
    },
    {
      id: 'quickstart',
      navLabel: '2. Quick Start',
      title: '2. First 60 Seconds on Mac & Phone',
      summary:
        'Send a prompt immediately, attach documents, or tap one of the four Cowork Playbooks right below the Composer.',
      sections: [
        {
          heading: 'Composer Controls & Attachments',
          bullets: [
            'Tap the `+` icon inside the composer to attach PDFs (indexed locally for `search_docs`) or text/code files. Image understanding is not enabled in this text-model demo.',
            'On the empty home screen, use the four quick Cowork Playbooks (`Check Bookings`, `Email → Calendar`, `Expense CSV & GST`, `Drive / URL Brief`) to pre-fill proven prompts.',
            'Open Settings → Developer Mode if you want live Time-To-First-Token (`TTFT`), `tok/s` decode throughput, prompt debugging, or custom system prompts.',
          ],
        },
        {
          heading: 'Header Controls',
          bullets: [
            'Workspace: Opens the split pane on Mac or full-screen artifact sheet on Android for `.md`, `.csv`, and `.html` deliverables.',
            'Connect: Shows a green dot and count when Google Workspace is linked.',
            'Terminus 1 dropdown: Switch detected local GGUF / runtime models whenever multiple runtimes are available.',
          ],
        },
      ],
    },
    {
      id: 'connections',
      navLabel: '3. Connect Google',
      title: '3. Connecting Live Apps (Zero Backend)',
      summary:
        'Ask Terminus 1 to read bookings, check availability, search Gmail, or update events directly from your device.',
      callout:
        'No middleman servers see your tokens: OAuth tokens stay solely in your device’s local storage.',
      sections: [
        {
          heading: 'Google Workspace (Calendar, Gmail, Tasks, Drive, Contacts)',
          bullets: [
            'Tap Connect in the top header (or Workspace → Connections).',
            'Mac / Desktop Web: Enter your Google Web OAuth Client ID and click Sign in to grant read/write Calendar, Gmail, Tasks, Drive Readonly, and Contacts Readonly scopes via Google Identity Services.',
            'Android / Quick Testing: Tap "Paste access token instead", paste a valid Bearer token (`ya29.…` from Google OAuth Playground), and press Connect Token.',
            'Check the green Connected badge and email address; revoke or disconnect anytime in one tap.',
          ],
        },
      ],
    },
    {
      id: 'safety',
      navLabel: '4. Action & Safety Gate',
      title: '4. Auto-Read vs. Human Confirmation Gate',
      summary:
        'Reads happen automatically in milliseconds; any action that changes live data, drafts messages, spends money, or opens an external phone app pauses on an approval card until you tap Confirm.',
      safetyRows: [
        {
          capability: 'Calendar List & Free Slots',
          mode: 'auto',
          detail: 'Reads upcoming events or free 30–60 min slots and projects only key fields.',
        },
        {
          capability: 'Calendar Create / Reschedule / Delete',
          mode: 'confirm',
          detail: 'Shows title, formatted time, location, and Event ID on a confirmation card before calling Google Calendar.',
        },
        {
          capability: 'Gmail Search & MIME Read',
          mode: 'auto',
          detail: 'Decodes Base64URL emails, strips quoted reply noise, and archives long threads to Workspace.',
        },
        {
          capability: 'Gmail Draft / WhatsApp / Maps / UPI',
          mode: 'confirm',
          detail: 'Previews recipient, subject, amount (`₹`), or intent payload and waits for your explicit tap.',
        },
        {
          capability: 'Drive Docs/Sheets Export & Tasks List',
          mode: 'auto',
          detail: 'Exports Google Docs to Markdown or Sheets to CSV directly inside Workspace.',
        },
        {
          capability: 'Calculator, Weather & Timer',
          mode: 'auto',
          detail: 'Runs deterministic math, Open-Meteo forecasts, and countdown timers cleanly.',
        },
      ],
      sections: [
        {
          heading: 'Customizing Confirmation Rules',
          body: 'In Settings → Developer Mode → Tools, or inside Connections for Google Tasks mutations, you can inspect or adjust confirmation gates per tool.',
        },
      ],
    },
    {
      id: 'workspace',
      navLabel: '5. Workspace & Artifacts',
      title: '5. Cowork Workspace — Tables, Checklists & Widgets',
      summary:
        'Turn conversations into living files you can preview, edit inline, pin back into future turns, or export anywhere.',
      sections: [
        {
          heading: 'Rich File Previews (Preview / Raw / Edit)',
          bullets: [
            'Spreadsheets (`.csv`): Renders numbered rows and automatically calculates numeric column totals (`Sum`) in the footer.',
            'Action Briefs (`.md`): Checkboxes (`- [ ] Task`) are interactive — tap any box in Preview mode to check it off and persist immediately.',
            'Visual Widgets (`.html`): Renders interactive single-file dashboards inside a safe sandboxed iframe (`allow-scripts`).',
          ],
        },
        {
          heading: 'Sync, Pin & Export',
          bullets: [
            'Pin to Chat: Attaches the selected file (within strict token budget) as grounded context for every reply in the conversation.',
            'Link Mac Folder: On desktop Chromium browsers, mount any local directory so artifacts read and write straight to disk.',
            'Import & Export / Share: Import `.md`, `.csv`, `.txt`, `.json`, or `.html` files on phone or desktop, and share deliverables natively.',
          ],
        },
      ],
    },
    {
      id: 'prompts',
      navLabel: '6. Prompt Playbook',
      title: '6. Field-Tested Prompts (Tap to Launch)',
      summary:
        'Use any prompt below directly in chat — Tap "Try Prompt" to load it into the Composer immediately.',
      recipes: [
        {
          title: 'Inspect Bookings & Free Windows',
          tag: 'Calendar Auto-Read',
          prompt:
            'Look at my Google Calendar bookings and open 1-hour slots for tomorrow, and summarize clearly.',
          explanation:
            'Combines `calendar.list` and `calendar.free_slots` automatically using compact projection formatting.',
        },
        {
          title: 'Reschedule Safely with Approval',
          tag: 'Confirm Gate',
          prompt: 'Reschedule my Team Sync meeting tomorrow to 4:00 PM.',
          explanation:
            'Finds the matching event ID, prepares the updated timestamp, and pauses on a confirmation preview card before sending PATCH.',
        },
        {
          title: 'Email → Calendar Sync',
          tag: 'Multi-Step',
          prompt:
            'Search my Gmail for any flight or hotel booking confirmation and prepare a Google Calendar event with the PNR in notes.',
          explanation:
            'Reads decoded Gmail MIME text cleanly without quoted clutter, then prepares a confirm-gated `calendar.create` card.',
        },
        {
          title: 'Expense Table + 18% GST Calculation',
          tag: 'Compute + CSV',
          prompt:
            'Compute 18% GST on Hotel 3200, Cab 850, and Dinner 1300, then save an expenses.csv table in workspace.',
          explanation:
            'Uses exact `<1 ms` arithmetic via `calculate` and creates an interactive summed CSV sheet in Workspace.',
        },
        {
          title: 'Meeting Notes → Interactive Checklist',
          tag: 'Workspace + Pin',
          prompt:
            'Turn my pinned notes into a concise action plan brief.md with `- [ ]` checklist items saved in workspace.',
          explanation:
            'Produces clickable Markdown checkboxes you can track across sessions.',
        },
      ],
      sections: [
        {
          heading: 'Pro Tip for 1.57B Models',
          body: 'Keep requests concrete (names, dates, filenames like `expenses.csv` or `brief.md`) and start a Fresh Thread whenever switching to an unrelated topic so KV cache stays warm and uncluttered.',
        },
      ],
    },
    {
      id: 'fieldguide',
      navLabel: '7. Offline & Troubleshooting',
      title: '7. Offline Matrix & Troubleshooting Field Guide',
      summary:
        'Diagnose local server ports, token expiries, and context budgets quickly.',
      sections: [
        {
          heading: 'What Works 100% Offline vs. Online',
          bullets: [
            'Browser-local: Workspace files, calculator, PDF indexing, timers, and local task files. Chat and reasoning require an internet connection to the hosted model.',
            'Requires Internet / LAN: Google Calendar, Gmail, Tasks sync, Drive export, Contacts, Open-Meteo Weather, and configured `web_lookup` search API keys.',
          ],
        },
        {
          heading: 'Quick Fixes',
          bullets: [
            'Wrong local port (`11434` vs `11435`): If Ollama has 0 models on `11434`, Compact automatically probes loopback `127.0.0.1:11435`. Verify your GGUF runtime in Settings → Runtime URL & click Refresh Models.',
            'Google token expired: Google browser OAuth access tokens typically last ~60 minutes; reopen Connect in the header and re-authorize or paste a refreshed token.',
            'Slow replies after long conversations: Tap `+ New Thread` and Pin only the 1–2 files needed in Workspace so prompt tokens stay compact.',
          ],
        },
      ],
    },
  ],
};
