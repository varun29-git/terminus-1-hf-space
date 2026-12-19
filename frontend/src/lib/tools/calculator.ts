export interface CalculationResult {
  result: number;
  formatted: string;
  unit?: string;
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  abs: Math.abs,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  exp: Math.exp,
  ln: Math.log,
  log: (x: number, base?: number) =>
    base !== undefined ? Math.log(x) / Math.log(base) : Math.log10(x),
  log10: Math.log10,
  log2: Math.log2,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  pow: Math.pow,
  min: Math.min,
  max: Math.max,
  sum: (...args: number[]) => args.reduce((acc, n) => acc + n, 0),
  avg: (...args: number[]) =>
    args.length === 0 ? Number.NaN : args.reduce((acc, n) => acc + n, 0) / args.length,
  emi: (principal: number, annualRatePct: number, months: number) => {
    const r = annualRatePct / 12 / 100;
    if (months <= 0) return Number.NaN;
    if (r === 0) return principal / months;
    const factor = (1 + r) ** months;
    return (principal * r * factor) / (factor - 1);
  },
  compound: (principal: number, annualRatePct: number, years: number, periodsPerYear = 1) =>
    principal * (1 + annualRatePct / 100 / periodsPerYear) ** (periodsPerYear * years),
};

interface LinearUnitGroup {
  factors: Record<string, number>;
  canonicalLabel: Record<string, string>;
}

const LINEAR_UNIT_GROUPS: readonly LinearUnitGroup[] = [
  {
    // Base: meter
    factors: {
      mm: 1e-3,
      millimeter: 1e-3,
      millimeters: 1e-3,
      cm: 1e-2,
      centimeter: 1e-2,
      centimeters: 1e-2,
      m: 1,
      meter: 1,
      meters: 1,
      km: 1e3,
      kilometer: 1e3,
      kilometers: 1e3,
      in: 0.0254,
      inch: 0.0254,
      inches: 0.0254,
      ft: 0.3048,
      foot: 0.3048,
      feet: 0.3048,
      yd: 0.9144,
      yard: 0.9144,
      yards: 0.9144,
      mi: 1609.344,
      mile: 1609.344,
      miles: 1609.344,
    },
    canonicalLabel: {
      mm: 'mm',
      millimeter: 'mm',
      millimeters: 'mm',
      cm: 'cm',
      centimeter: 'cm',
      centimeters: 'cm',
      m: 'm',
      meter: 'm',
      meters: 'm',
      km: 'km',
      kilometer: 'km',
      kilometers: 'km',
      in: 'in',
      inch: 'in',
      inches: 'in',
      ft: 'ft',
      foot: 'ft',
      feet: 'ft',
      yd: 'yd',
      yard: 'yd',
      yards: 'yd',
      mi: 'miles',
      mile: 'miles',
      miles: 'miles',
    },
  },
  {
    // Base: gram
    factors: {
      mg: 1e-3,
      milligram: 1e-3,
      milligrams: 1e-3,
      g: 1,
      gm: 1,
      gram: 1,
      grams: 1,
      kg: 1e3,
      kilogram: 1e3,
      kilograms: 1e3,
      lb: 453.59237,
      lbs: 453.59237,
      pound: 453.59237,
      pounds: 453.59237,
      oz: 28.349523125,
      ounce: 28.349523125,
      ounces: 28.349523125,
    },
    canonicalLabel: {
      mg: 'mg',
      milligram: 'mg',
      milligrams: 'mg',
      g: 'g',
      gm: 'g',
      gram: 'g',
      grams: 'g',
      kg: 'kg',
      kilogram: 'kg',
      kilograms: 'kg',
      lb: 'lb',
      lbs: 'lb',
      pound: 'lb',
      pounds: 'lb',
      oz: 'oz',
      ounce: 'oz',
      ounces: 'oz',
    },
  },
  {
    // Base: milliliter
    factors: {
      ml: 1,
      milliliter: 1,
      milliliters: 1,
      l: 1000,
      liter: 1000,
      liters: 1000,
      litre: 1000,
      litres: 1000,
      gal: 3785.411784,
      gallon: 3785.411784,
      gallons: 3785.411784,
    },
    canonicalLabel: {
      ml: 'ml',
      milliliter: 'ml',
      milliliters: 'ml',
      l: 'L',
      liter: 'L',
      liters: 'L',
      litre: 'L',
      litres: 'L',
      gal: 'gal',
      gallon: 'gal',
      gallons: 'gal',
    },
  },
  {
    // Base: byte
    factors: {
      b: 1,
      byte: 1,
      bytes: 1,
      kb: 1024,
      kib: 1024,
      mb: 1024 ** 2,
      mib: 1024 ** 2,
      gb: 1024 ** 3,
      gib: 1024 ** 3,
      tb: 1024 ** 4,
      tib: 1024 ** 4,
    },
    canonicalLabel: {
      b: 'B',
      byte: 'B',
      bytes: 'B',
      kb: 'KB',
      kib: 'KiB',
      mb: 'MB',
      mib: 'MiB',
      gb: 'GB',
      gib: 'GiB',
      tb: 'TB',
      tib: 'TiB',
    },
  },
  {
    // Base: m/s
    factors: {
      'm/s': 1,
      mps: 1,
      'km/h': 1000 / 3600,
      kmh: 1000 / 3600,
      kph: 1000 / 3600,
      mph: 1609.344 / 3600,
      knot: 1852 / 3600,
      knots: 1852 / 3600,
    },
    canonicalLabel: {
      'm/s': 'm/s',
      mps: 'm/s',
      'km/h': 'km/h',
      kmh: 'km/h',
      kph: 'km/h',
      mph: 'mph',
      knot: 'knots',
      knots: 'knots',
    },
  },
  {
    // Base: second
    factors: {
      ms: 1e-3,
      s: 1,
      sec: 1,
      secs: 1,
      second: 1,
      seconds: 1,
      min: 60,
      mins: 60,
      minute: 60,
      minutes: 60,
      h: 3600,
      hr: 3600,
      hrs: 3600,
      hour: 3600,
      hours: 3600,
      d: 86400,
      day: 86400,
      days: 86400,
    },
    canonicalLabel: {
      ms: 'ms',
      s: 's',
      sec: 's',
      secs: 's',
      second: 's',
      seconds: 's',
      min: 'min',
      mins: 'min',
      minute: 'min',
      minutes: 'min',
      h: 'hr',
      hr: 'hr',
      hrs: 'hr',
      hour: 'hr',
      hours: 'hr',
      d: 'days',
      day: 'days',
      days: 'days',
    },
  },
];

const TEMP_ALIASES: Record<string, 'C' | 'F' | 'K'> = {
  c: 'C',
  celsius: 'C',
  degc: 'C',
  '°c': 'C',
  f: 'F',
  fahrenheit: 'F',
  degf: 'F',
  '°f': 'F',
  k: 'K',
  kelvin: 'K',
};

function convertTemperature(value: number, fromRaw: string, toRaw: string): CalculationResult | null {
  const from = TEMP_ALIASES[fromRaw.toLowerCase()];
  const to = TEMP_ALIASES[toRaw.toLowerCase()];
  if (!from || !to) return null;

  const celsius =
    from === 'C' ? value : from === 'F' ? ((value - 32) * 5) / 9 : value - 273.15;
  const result =
    to === 'C' ? celsius : to === 'F' ? (celsius * 9) / 5 + 32 : celsius + 273.15;
  const formatted = formatNumber(result);
  return { result: Number(formatted), formatted: `${formatted} °${to}`, unit: `°${to}` };
}

function convertUnits(value: number, fromRaw: string, toRaw: string): CalculationResult | null {
  const temp = convertTemperature(value, fromRaw, toRaw);
  if (temp) return temp;

  const fromKey = fromRaw.toLowerCase();
  const toKey = toRaw.toLowerCase();
  for (const group of LINEAR_UNIT_GROUPS) {
    const f = group.factors[fromKey];
    const t = group.factors[toKey];
    if (f !== undefined && t !== undefined) {
      const converted = (value * f) / t;
      const clean = cleanFloat(converted);
      const unit = group.canonicalLabel[toKey] ?? toRaw;
      const formatted = formatNumber(clean);
      return { result: clean, formatted: `${formatted} ${unit}`, unit };
    }
  }
  return null;
}

function cleanFloat(n: number): number {
  if (!Number.isFinite(n)) return n;
  if (n === 0) return 0;
  const rounded12 = Number(n.toPrecision(12));
  return Math.abs(rounded12 - Math.round(rounded12)) < 1e-11 ? Math.round(rounded12) : rounded12;
}

function formatNumber(n: number): string {
  const clean = cleanFloat(n);
  if (Number.isInteger(clean)) return clean.toString();
  return clean.toString();
}

function preprocessExpression(raw: string): string {
  let s = raw
    .trim()
    .replace(/[₹$€£]/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/\*\*/g, '^')
    // Strip western (1,000,000) or Indian (1,25,000) digit commas, leaving spaced function commas intact.
    .replace(/(\d),(?=(?:\d{2},)*\d{3}\b)/g, '$1')
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs)\b/gi, '($1*100000)')
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:crore|crores|cr)\b/gi, '($1*10000000)')
    .replace(/\bmod\b/gi, ' % ')
    .replace(/\b(\d+(?:\.\d+)?)\s*%\s*of\b/gi, '($1/100)*');

  // Retail tax/discount shorthand: "<num> + <pct>%" -> "<num> * (1 + <pct>/100)" when % is not followed by *, /, ^, or an operand.
  s = s.replace(
    /(\d+(?:\.\d+)?|\))\s*([+-])\s*(\d+(?:\.\d+)?)\s*%(?=\s*(?:[+\-),]|$))/g,
    '$1*(1$2($3/100))',
  );
  // Remaining postfix percentages not used as binary modulo (e.g. "15% * 200").
  s = s.replace(/(\d+(?:\.\d+)?)\s*%(?=\s*(?:[+\-*/^),]|$))/g, '($1/100)');
  return s;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/\d|\./.test(ch)) {
      let numStr = '';
      let sawDot = false;
      while (i < expr.length && (/\d/.test(expr[i]!) || (expr[i] === '.' && !sawDot))) {
        if (expr[i] === '.') sawDot = true;
        numStr += expr[i];
        i += 1;
      }
      if (expr[i] === 'e' || expr[i] === 'E') {
        const expMatch = expr.slice(i).match(/^[eE][+-]?\d+/);
        if (expMatch) {
          numStr += expMatch[0];
          i += expMatch[0].length;
        }
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) throw new Error(`Invalid number "${numStr}"`);
      tokens.push({ type: 'num', value });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i]!)) {
        ident += expr[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }
    if ('+-*/%^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    throw new Error(`Unsupported character "${ch}"`);
  }

  // Insert implicit multiplication (e.g. "2pi", "2(3+4)", "(1+2)(3+4)").
  const normalized: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const prev = normalized[normalized.length - 1];
    const curr = tokens[idx]!;
    if (prev) {
      const prevEndsValue =
        prev.type === 'num' ||
        (prev.type === 'paren' && prev.value === ')') ||
        (prev.type === 'ident' && !(curr.type === 'paren' && curr.value === '('));
      const currStartsValue =
        curr.type === 'num' ||
        curr.type === 'ident' ||
        (curr.type === 'paren' && curr.value === '(');
      if (prevEndsValue && currStartsValue) {
        normalized.push({ type: 'op', value: '*' });
      }
    }
    normalized.push(curr);
  }
  return normalized;
}

function evaluateTokens(tokens: Token[]): number {
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => {
    const tok = tokens[pos];
    pos += 1;
    return tok;
  };

  function parseExpression(): number {
    let left = parseTerm();
    while (true) {
      const tok = peek();
      if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const right = parseTerm();
        left = tok.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (true) {
      const tok = peek();
      if (tok?.type === 'op' && (tok.value === '*' || tok.value === '/' || tok.value === '%')) {
        consume();
        const right = parseUnary();
        if (tok.value === '*') left *= right;
        else if (tok.value === '/') {
          if (right === 0) throw new Error('Division by zero');
          left /= right;
        } else {
          if (right === 0) throw new Error('Modulo by zero');
          left %= right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): number {
    const tok = peek();
    if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const val = parseUnary();
      return tok.value === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    const tok = peek();
    if (tok?.type === 'op' && tok.value === '^') {
      consume();
      const exponent = parseUnary();
      return base ** exponent;
    }
    return base;
  }

  function parsePrimary(): number {
    const tok = consume();
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok.type === 'num') return tok.value;
    if (tok.type === 'paren' && tok.value === '(') {
      const val = parseExpression();
      const close = consume();
      if (close?.type !== 'paren' || close.value !== ')') {
        throw new Error('Missing closing parenthesis');
      }
      return val;
    }
    if (tok.type === 'ident') {
      if (peek()?.type === 'paren' && (peek() as { value: string }).value === '(') {
        consume();
        const args: number[] = [];
        if (!(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        const close = consume();
        if (close?.type !== 'paren' || close.value !== ')') {
          throw new Error(`Missing ")" in ${tok.value}()`);
        }
        const fn = FUNCTIONS[tok.value];
        if (!fn) throw new Error(`Unknown function "${tok.value}"`);
        const val = fn(...args);
        if (!Number.isFinite(val)) throw new Error(`Math error in ${tok.value}()`);
        return val;
      }
      const constant = CONSTANTS[tok.value];
      if (constant !== undefined) return constant;
      throw new Error(`Unknown symbol "${tok.value}"`);
    }
    throw new Error('Unexpected token in expression');
  }

  const result = parseExpression();
  if (pos !== tokens.length) {
    throw new Error('Unexpected trailing input in expression');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Result is not a finite number');
  }
  return result;
}

/**
 * Safely evaluates arithmetic expressions, percentages, math functions, and unit conversions
 * using a recursive-descent parser without `eval`, `Function`, or Pyodide WASM overhead.
 */
export function evaluateCalculation(rawExpression: string): CalculationResult {
  const trimmed = rawExpression.trim();
  if (!trimmed) {
    throw new Error('No expression provided.');
  }

  // Detect unit conversion pattern: "<expr> <src_unit> (in|to) <dst_unit>"
  const convMatch = trimmed.match(
    /^(.+?)\s*([a-zA-Z°]+(?:\/[a-zA-Z]+)?)\s+(?:in|to)\s+([a-zA-Z°]+(?:\/[a-zA-Z]+)?)$/i,
  );
  if (convMatch) {
    const [, lhsExpr, fromUnit, toUnit] = convMatch;
    if (lhsExpr && fromUnit && toUnit) {
      const valueTokens = tokenize(preprocessExpression(lhsExpr));
      const baseValue = evaluateTokens(valueTokens);
      const converted = convertUnits(baseValue, fromUnit, toUnit);
      if (converted) return converted;
    }
  }

  const processed = preprocessExpression(trimmed);
  const tokens = tokenize(processed);
  const rawResult = evaluateTokens(tokens);
  const clean = cleanFloat(rawResult);
  return {
    result: clean,
    formatted: formatNumber(clean),
  };
}
