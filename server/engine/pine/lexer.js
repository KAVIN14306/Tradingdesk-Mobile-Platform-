// Pine Script lexer: produces tokens with NL / INDENT / DEDENT like Python,
// handling bracket continuation, trailing/leading operator continuation and
// Pine's "wrapped line" rule (indent that is not a multiple of 4).

export class PineError extends Error {
  constructor(msg, line) {
    super(line ? `line ${line}: ${msg}` : msg);
    this.line = line || 0;
    this.pineMsg = msg;
  }
}

const KEYWORDS = new Set([
  'if', 'else', 'for', 'to', 'by', 'in', 'while', 'switch', 'var', 'varip',
  'break', 'continue', 'true', 'false', 'and', 'or', 'not',
]);

const OPS3 = [];
const OPS2 = new Set([':=', '==', '!=', '<=', '>=', '=>', '+=', '-=', '*=', '/=', '%=']);
const OPS1 = new Set(['+', '-', '*', '/', '%', '<', '>', '=', '?', ':', ',', '.', '(', ')', '[', ']']);

const TRAILING = new Set(['+', '-', '*', '/', '%', '==', '!=', '<', '>', '<=', '>=', '=', '?', ':', ',', ':=', '+=', '-=', '*=', '/=', '%=', '(', '[']);
const LEADING = new Set(['?', ':', '==', '!=', '<=', '>=', '<', '>', '+', '-', '*', '/', '%']);

const isIdStart = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
const isDigit = (c) => c >= '0' && c <= '9';
const isIdPart = (c) => isIdStart(c) || isDigit(c);
const isHex = (c) => isDigit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');

function scanLine(s, lineNo, colBase, out, state) {
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '/' && s[i + 1] === '/') break; // comment
    const col = colBase + i;
    if (c === '"' || c === "'") {
      const q = c;
      let j = i + 1;
      let v = '';
      let closed = false;
      while (j < n) {
        const d = s[j];
        if (d === '\\' && j + 1 < n) {
          const e = s[j + 1];
          v += e === 'n' ? '\n' : e === 't' ? '\t' : e;
          j += 2;
          continue;
        }
        if (d === q) { closed = true; j++; break; }
        v += d;
        j++;
      }
      if (!closed) throw new PineError('unterminated string literal', lineNo);
      out.push({ type: 'str', value: v, line: lineNo, col });
      i = j;
      continue;
    }
    if (isDigit(c) || (c === '.' && isDigit(s[i + 1] || ''))) {
      const m = /^(\d+\.\d*|\.\d+|\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
      out.push({ type: 'num', value: parseFloat(m[0]), line: lineNo, col, isInt: !/[.eE]/.test(m[0]) });
      i += m[0].length;
      continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < n && isIdPart(s[j])) j++;
      const w = s.slice(i, j);
      out.push({ type: KEYWORDS.has(w) ? 'kw' : 'id', value: w, line: lineNo, col });
      i = j;
      continue;
    }
    if (c === '#') {
      let j = i + 1;
      while (j < n && isHex(s[j])) j++;
      const len = j - i - 1;
      if (len !== 6 && len !== 8) throw new PineError('invalid color literal', lineNo);
      out.push({ type: 'color', value: s.slice(i, j), line: lineNo, col });
      i = j;
      continue;
    }
    const two = s.substr(i, 2);
    if (OPS2.has(two)) {
      out.push({ type: 'op', value: two, line: lineNo, col });
      i += 2;
      continue;
    }
    if (OPS1.has(c)) {
      if (c === '(' || c === '[') state.depth++;
      else if (c === ')' || c === ']') state.depth--;
      out.push({ type: 'op', value: c, line: lineNo, col });
      i++;
      continue;
    }
    throw new PineError(`unexpected character '${c}'`, lineNo);
  }
}

export function tokenize(src) {
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  const toks = [];
  const indents = [0];
  const state = { depth: 0 };
  let version = null;
  let lastLine = 1;

  const push = (type, line) => toks.push({ type, value: type, line, col: 0 });
  const last = () => toks[toks.length - 1];

  for (let ln = 0; ln < lines.length; ln++) {
    const raw = lines[ln];
    const lineNo = ln + 1;
    if (version === null) {
      const vm = /^\s*\/\/\s*@version\s*=\s*(\d+)/.exec(raw);
      if (vm) version = parseInt(vm[1], 10);
    }
    let col = 0;
    let k = 0;
    while (k < raw.length && (raw[k] === ' ' || raw[k] === '\t')) {
      col += raw[k] === '\t' ? 4 : 1;
      k++;
    }
    const rest = raw.slice(k);
    if (rest === '' || rest.startsWith('//')) continue;
    const depthBefore = state.depth;
    const lineToks = [];
    scanLine(rest, lineNo, k, lineToks, state);
    if (!lineToks.length) continue;
    lastLine = lineNo;
    const first = lineToks[0];
    const prev = last();
    let continuation = false;
    if (depthBefore > 0 && prev) continuation = true;
    else if (prev && prev.type !== 'nl' && prev.type !== 'indent' && prev.type !== 'dedent') {
      if ((prev.type === 'op' && TRAILING.has(prev.value)) || (prev.type === 'kw' && (prev.value === 'and' || prev.value === 'or' || prev.value === 'not'))) continuation = true;
      else if ((first.type === 'op' && LEADING.has(first.value) && !((first.value === '-' || first.value === '+') && lineToks.some((x) => x.type === 'op' && x.value === '=>'))) || (first.type === 'kw' && (first.value === 'and' || first.value === 'or'))) continuation = true;
      else if (col % 4 !== 0 && col > indents[indents.length - 1]) continuation = true;
    }
    if (!continuation) {
      if (prev && prev.type !== 'nl' && prev.type !== 'indent' && prev.type !== 'dedent') push('nl', prev.line);
      else if (prev && (prev.type === 'dedent' || prev.type === 'indent') ) { /* no NL needed */ }
      const top = indents[indents.length - 1];
      if (col > top) {
        indents.push(col);
        push('indent', lineNo);
      } else if (col < top) {
        while (col < indents[indents.length - 1]) {
          indents.pop();
          push('dedent', lineNo);
        }
        if (col !== indents[indents.length - 1]) throw new PineError('inconsistent indentation', lineNo);
      }
    }
    for (const t of lineToks) toks.push(t);
  }
  if (state.depth > 0) throw new PineError('unclosed parenthesis or bracket', lastLine);
  const p = last();
  if (p && p.type !== 'nl' && p.type !== 'dedent') push('nl', lastLine);
  while (indents.length > 1) {
    indents.pop();
    push('dedent', lastLine);
  }
  toks.push({ type: 'eof', value: 'eof', line: lastLine + 1, col: 0 });
  return { tokens: toks, version };
}
