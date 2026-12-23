// Recursive-descent parser for Pine Script (v4/v5/v6 subset). Everything is an
// expression-ish node; blocks evaluate to their last statement.
import { PineError } from './lexer.js';

const ASSIGN_OPS = new Set(['=', ':=', '+=', '-=', '*=', '/=', '%=']);
const QUALIFIERS = new Set(['const', 'simple', 'series', 'input']);

export function parse(tokens) {
  let p = 0;
  const peek = (k = 0) => tokens[Math.min(p + k, tokens.length - 1)];
  const next = () => tokens[p++];
  const isOp = (v, k = 0) => { const t = peek(k); return t.type === 'op' && t.value === v; };
  const isKw = (v, k = 0) => { const t = peek(k); return t.type === 'kw' && t.value === v; };
  const err = (msg, t = peek()) => { throw new PineError(msg, t.line); };
  const expectOp = (v) => { if (!isOp(v)) err(`expected '${v}' but found '${peek().value}'`); return next(); };
  const expectKw = (v) => { if (!isKw(v)) err(`expected '${v}' but found '${peek().value}'`); return next(); };
  const skipNl = () => { while (peek().type === 'nl') p++; };

  function endStatement() {
    const t = peek();
    if (t.type === 'nl') { while (peek().type === 'nl') p++; return; }
    if (t.type === 'eof' || t.type === 'dedent') return;
    if (tokens[p - 1] && tokens[p - 1].type === 'dedent') return;
    err(`unexpected '${t.value}'`, t);
  }

  function parseProgram() {
    const body = [];
    skipNl();
    while (peek().type !== 'eof') {
      if (peek().type === 'indent') err('unexpected indentation');
      if (peek().type === 'dedent') { p++; continue; }
      body.push(parseStatement());
      endStatement();
      skipNl();
    }
    return { type: 'Program', body };
  }

  function parseBlock() {
    // expects NL INDENT stmts DEDENT
    const startTok = peek();
    if (peek().type === 'nl') skipNl();
    if (peek().type !== 'indent') err('expected an indented block', startTok);
    next();
    const body = [];
    skipNl();
    while (peek().type !== 'dedent' && peek().type !== 'eof') {
      if (peek().type === 'indent') err('unexpected indentation');
      body.push(parseStatement());
      endStatement();
      skipNl();
    }
    if (peek().type === 'dedent') next();
    return { type: 'Block', body, line: startTok.line };
  }

  function matchingParen(i) {
    // tokens[i] is '(' ; returns index of matching ')'
    let d = 0;
    for (let k = i; k < tokens.length; k++) {
      const t = tokens[k];
      if (t.type === 'op') {
        if (t.value === '(' || t.value === '[') d++;
        else if (t.value === ')' || t.value === ']') { d--; if (d === 0) return k; }
      }
      if (t.type === 'eof') break;
    }
    return -1;
  }

  function skipBlockLine(withBlock = true) {
    // skip to end of logical line and (optionally) a following indented block
    while (peek().type !== 'nl' && peek().type !== 'eof') p++;
    if (!withBlock) return;
    skipNl();
    if (peek().type === 'indent') {
      let d = 0;
      while (peek().type !== 'eof') {
        const t = next();
        if (t.type === 'indent') d++;
        else if (t.type === 'dedent') { d--; if (d === 0) break; }
      }
    }
  }

  // Detects `[qualifier] type[<..>][[]] name =` starting at index i. Returns index of name token or -1.
  function declHeadAt(i) {
    let k = i;
    while (tokens[k].type === 'id' && QUALIFIERS.has(tokens[k].value) && tokens[k + 1].type === 'id') k++;
    if (tokens[k].type !== 'id') return -1;
    k++;
    if (tokens[k].type === 'op' && tokens[k].value === '<') {
      let d = 0;
      while (k < tokens.length) {
        const t = tokens[k];
        if (t.type === 'op' && t.value === '<') d++;
        else if (t.type === 'op' && t.value === '>') { d--; if (d === 0) { k++; break; } }
        else if (t.type === 'nl' || t.type === 'eof') return -1;
        k++;
      }
    }
    if (tokens[k].type === 'op' && tokens[k].value === '[' && tokens[k + 1].type === 'op' && tokens[k + 1].value === ']') k += 2;
    if (tokens[k].type === 'id' && tokens[k + 1].type === 'op' && tokens[k + 1].value === '=') return k;
    return -1;
  }

  function parseStatement() {
    const first = parseStatement1();
    if (!isOp(',') || first.type === 'FuncDef' || first.type === 'If' || first.type === 'For' || first.type === 'While' || first.type === 'Switch') return first;
    const items = [first];
    while (isOp(',')) { next(); items.push(parseStatement1()); }
    return { type: 'Seq', items, line: first.line };
  }

  function parseStatement1() {
    const t = peek();
    if (t.type === 'kw') {
      switch (t.value) {
        case 'if': return parseIf();
        case 'for': return parseFor();
        case 'while': return parseWhile();
        case 'switch': return parseSwitch();
        case 'break': next(); return { type: 'Break', line: t.line };
        case 'continue': next(); return { type: 'Continue', line: t.line };
        case 'var':
        case 'varip': {
          next();
          const head = declHeadAt(p);
          if (head >= 0) p = head;
          const nameTok = next();
          if (nameTok.type !== 'id') err('expected variable name', nameTok);
          expectOp('=');
          const init = parseExpr();
          return { type: 'Decl', name: nameTok.value, init, isVar: true, line: t.line };
        }
        default: break;
      }
    }
    if (t.type === 'id') {
      if (t.value === 'import' && peek(1).type === 'id') {
        skipBlockLine(false);
        return { type: 'Unsupported', what: 'import', line: t.line };
      }
      if (t.value === 'export') { next(); return parseStatement(); }
      if (t.value === 'type' && peek(1).type === 'id' && peek(2).type === 'nl') return parseTypeDef();
      if (t.value === 'enum' && peek(1).type === 'id' && peek(2).type === 'nl') return parseEnumDef();
      if (t.value === 'method' && peek(1).type === 'id' && isOp('(', 2)) {
        next();
        const f = parseFuncDef();
        f.isMethod = true;
        return f;
      }
      if (isOp('(', 1)) {
        const close = matchingParen(p + 1);
        if (close > 0 && tokens[close + 1].type === 'op' && tokens[close + 1].value === '=>') return parseFuncDef();
      }
      const head = declHeadAt(p);
      if (head >= 0 && head > p) {
        p = head;
        const nameTok = next();
        expectOp('=');
        const init = parseExpr();
        return { type: 'Decl', name: nameTok.value, init, isVar: false, line: t.line };
      }
    }
    if (t.type === 'op' && t.value === '[') {
      const close = matchingParen(p);
      if (close > 0 && tokens[close + 1].type === 'op' && tokens[close + 1].value === '=') {
        next();
        const names = [];
        while (!isOp(']')) {
          const nt = next();
          if (nt.type !== 'id') err('expected identifier in tuple declaration', nt);
          names.push(nt.value);
          if (isOp(',')) next();
        }
        expectOp(']');
        expectOp('=');
        const init = parseExpr();
        return { type: 'TupleDecl', names, init, line: t.line };
      }
    }
    const expr = parseExpr();
    const at = peek();
    if (at.type === 'op' && ASSIGN_OPS.has(at.value)) {
      if (expr.type === 'Member' && at.value !== '=') {
        next();
        const rhs = parseExpr();
        return { type: 'AssignMember', target: expr, op: at.value, value: rhs, line: t.line };
      }
      if (expr.type === 'Member' && at.value === '=') { next(); const rhs = parseExpr(); return { type: 'AssignMember', target: expr, op: ':=', value: rhs, line: t.line }; }
      if (expr.type !== 'Ident') err(`invalid assignment target`, at);
      next();
      const rhs = parseExpr();
      if (at.value === '=') return { type: 'Decl', name: expr.name, init: rhs, isVar: false, line: t.line };
      return { type: 'Assign', name: expr.name, op: at.value, value: rhs, line: t.line };
    }
    return expr;
  }

  function parseTypeDef() {
    const kw = next(); const nameTok = next(); skipNl();
    if (peek().type !== 'indent') err('expected an indented type body');
    next();
    const fields = [];
    skipNl();
    while (peek().type !== 'dedent' && peek().type !== 'eof') {
      while (peek().type === 'id' && QUALIFIERS.has(peek().value) && peek(1).type === 'id') next();
      const ty = next(); if (ty.type !== 'id') err('expected field type', ty);
      if (isOp('<')) { let d = 0; while (true) { const x = next(); if (x.type === 'op' && x.value === '<') d++; else if (x.type === 'op' && x.value === '>') { d--; if (d === 0) break; } else if (x.type === 'eof') err('bad field type'); } }
      if (isOp('[') && isOp(']', 1)) { next(); next(); }
      const fn = next(); if (fn.type !== 'id') err('expected field name', fn);
      let def = null;
      if (isOp('=')) { next(); def = parseExpr(); }
      fields.push({ name: fn.value, type: ty.value, def });
      endStatement(); skipNl();
    }
    if (peek().type === 'dedent') next();
    return { type: 'TypeDef', name: nameTok.value, fields, line: kw.line };
  }

  function parseEnumDef() {
    const kw = next(); const nameTok = next(); skipNl();
    if (peek().type !== 'indent') err('expected an indented enum body');
    next();
    const items = [];
    skipNl();
    while (peek().type !== 'dedent' && peek().type !== 'eof') {
      const it = next(); if (it.type !== 'id') err('expected enum member', it);
      let title = null;
      if (isOp('=')) { next(); title = parseExpr(); }
      items.push({ name: it.value, title });
      endStatement(); skipNl();
    }
    if (peek().type === 'dedent') next();
    return { type: 'EnumDef', name: nameTok.value, items, line: kw.line };
  }

  function parseFuncDef() {
    const nameTok = next();
    expectOp('(');
    const params = [];
    while (!isOp(')')) {
      // optional type prefix: [qualifier] type[<...>][[]] name
      let ptype = null;
      if (peek().type === 'id' && QUALIFIERS.has(peek().value) && peek(1).type === 'id') next();
      if (peek().type === 'id' && (peek(1).type === 'id' || (peek(1).type === 'kw' && ['by', 'to', 'in'].includes(peek(1).value)) || isOp('<', 1) || (isOp('[', 1) && isOp(']', 2)))) {
        ptype = next().value;
        if (isOp('<')) {
          let d = 0;
          while (true) {
            const t = next();
            if (t.type === 'op' && t.value === '<') d++;
            else if (t.type === 'op' && t.value === '>') { d--; if (d === 0) break; }
            else if (t.type === 'eof') err('bad parameter type');
          }
        }
        if (isOp('[') && isOp(']', 1)) { next(); next(); ptype = 'array'; }
      }
      const pt = next();
      if (pt.type !== 'id' && !(pt.type === 'kw' && ['by', 'to', 'in'].includes(pt.value))) err('expected parameter name', pt);
      let def = null;
      if (isOp('=')) { next(); def = parseExpr(); }
      params.push({ name: pt.value, def, ptype });
      if (isOp(',')) next();
      else if (!isOp(')')) err(`unexpected '${peek().value}' in parameter list`);
    }
    expectOp(')');
    expectOp('=>');
    let body;
    if (peek().type === 'nl') {
      body = parseBlock();
    } else {
      const e = parseStatement();
      body = { type: 'Block', body: [e], line: nameTok.line };
    }
    return { type: 'FuncDef', name: nameTok.value, params, body, line: nameTok.line };
  }

  function parseIf() {
    const t = expectKw('if');
    const cond = parseExpr();
    const then = parseBlock();
    let els = null;
    if (isKw('else')) {
      next();
      if (isKw('if')) {
        const nested = parseIf();
        els = { type: 'Block', body: [nested], line: nested.line };
      } else {
        els = parseBlock();
      }
    }
    return { type: 'If', cond, then, else: els, line: t.line };
  }

  function parseFor() {
    const t = expectKw('for');
    if (isOp('[')) {
      next();
      const a = next();
      expectOp(',');
      const b = next();
      expectOp(']');
      expectKw('in');
      const iter = parseExpr();
      const body = parseBlock();
      return { type: 'ForIn', idx: a.value, name: b.value, iter, body, line: t.line };
    }
    const v = next();
    if (v.type !== 'id') err('expected loop variable', v);
    if (isKw('in')) {
      next();
      const iter = parseExpr();
      const body = parseBlock();
      return { type: 'ForIn', idx: null, name: v.value, iter, body, line: t.line };
    }
    expectOp('=');
    const from = parseExpr();
    expectKw('to');
    const to = parseExpr();
    let step = null;
    if (isKw('by')) { next(); step = parseExpr(); }
    const body = parseBlock();
    return { type: 'For', name: v.value, from, to, step, body, line: t.line };
  }

  function parseWhile() {
    const t = expectKw('while');
    const cond = parseExpr();
    const body = parseBlock();
    return { type: 'While', cond, body, line: t.line };
  }

  function parseSwitch() {
    const t = expectKw('switch');
    let subject = null;
    if (peek().type !== 'nl') subject = parseExpr();
    skipNl();
    if (peek().type !== 'indent') err('expected an indented switch body');
    next();
    const cases = [];
    let def = null;
    skipNl();
    while (peek().type !== 'dedent' && peek().type !== 'eof') {
      let test = null;
      if (isOp('=>')) { /* default */ } else test = parseExpr();
      expectOp('=>');
      let body;
      if (peek().type === 'nl') body = parseBlock();
      else {
        const e = parseStatement();
        body = { type: 'Block', body: [e], line: e.line };
      }
      if (test === null) def = body;
      else cases.push({ test, body });
      endStatement();
      skipNl();
    }
    if (peek().type === 'dedent') next();
    return { type: 'Switch', subject, cases, def, line: t.line };
  }

  // ---------- expressions ----------
  function parseExpr() { return parseTernary(); }

  function parseTernary() {
    const cond = parseOr();
    if (isOp('?')) {
      const t = next();
      const a = parseTernary();
      expectOp(':');
      const b = parseTernary();
      return { type: 'Ternary', cond, a, b, line: t.line };
    }
    return cond;
  }

  function parseOr() {
    let l = parseAnd();
    while (isKw('or')) { const t = next(); const r = parseAnd(); l = { type: 'Binary', op: 'or', l, r, line: t.line }; }
    return l;
  }
  function parseAnd() {
    let l = parseEq();
    while (isKw('and')) { const t = next(); const r = parseEq(); l = { type: 'Binary', op: 'and', l, r, line: t.line }; }
    return l;
  }
  function parseEq() {
    let l = parseRel();
    while (isOp('==') || isOp('!=')) { const t = next(); const r = parseRel(); l = { type: 'Binary', op: t.value, l, r, line: t.line }; }
    return l;
  }
  function parseRel() {
    let l = parseAdd();
    while (isOp('<') || isOp('>') || isOp('<=') || isOp('>=')) { const t = next(); const r = parseAdd(); l = { type: 'Binary', op: t.value, l, r, line: t.line }; }
    return l;
  }
  function parseAdd() {
    let l = parseMul();
    while (isOp('+') || isOp('-')) { const t = next(); const r = parseMul(); l = { type: 'Binary', op: t.value, l, r, line: t.line }; }
    return l;
  }
  function parseMul() {
    let l = parseUnary();
    while (isOp('*') || isOp('/') || isOp('%')) { const t = next(); const r = parseUnary(); l = { type: 'Binary', op: t.value, l, r, line: t.line }; }
    return l;
  }
  function parseUnary() {
    if (isKw('not')) { const t = next(); return { type: 'Unary', op: 'not', e: parseUnary(), line: t.line }; }
    if (isOp('-') || isOp('+')) { const t = next(); return { type: 'Unary', op: t.value, e: parseUnary(), line: t.line }; }
    return parsePostfix();
  }

  function genericCallAhead() {
    // at '<' : check that it is <...> immediately followed by '('
    let d = 0;
    for (let k = p; k < tokens.length; k++) {
      const t = tokens[k];
      if (t.type === 'op' && t.value === '<') d++;
      else if (t.type === 'op' && t.value === '>') { d--; if (d === 0) return tokens[k + 1].type === 'op' && tokens[k + 1].value === '('; }
      else if (!(t.type === 'id' || (t.type === 'op' && (t.value === '.' || t.value === ',')))) return false;
    }
    return false;
  }

  function parseArgs() {
    expectOp('(');
    const args = [];
    while (!isOp(')')) {
      if (peek().type === 'eof') err('unclosed call');
      if ((peek().type === 'id' || peek().type === 'kw') && isOp('=', 1)) {
        const nt = next();
        next();
        args.push({ name: nt.value, value: parseExpr() });
      } else {
        args.push({ name: null, value: parseExpr() });
      }
      if (isOp(',')) next();
      else if (!isOp(')')) err(`expected ',' or ')' but found '${peek().value}'`);
    }
    expectOp(')');
    return args;
  }

  function parsePostfix() {
    let e = parsePrimary();
    for (;;) {
      const t = peek();
      if (t.type !== 'op') break;
      if (t.value === '.') {
        next();
        const nt = next();
        if (nt.type !== 'id' && nt.type !== 'kw') err('expected member name', nt);
        e = { type: 'Member', obj: e, name: nt.value, line: nt.line };
      } else if (t.value === '(') {
        const args = parseArgs();
        e = { type: 'Call', callee: e, args, line: t.line };
      } else if (t.value === '<' && e.type === 'Member' && e.name === 'new' && genericCallAhead()) {
        let d = 0;
        while (true) { const x = next(); if (x.type === 'op' && x.value === '<') d++; else if (x.type === 'op' && x.value === '>') { d--; if (d === 0) break; } }
      } else if (t.value === '[') {
        next();
        const idx = parseExpr();
        expectOp(']');
        e = { type: 'Index', base: e, idx, line: t.line };
      } else break;
    }
    return e;
  }

  function parsePrimary() {
    const t = peek();
    switch (t.type) {
      case 'num': next(); return { type: 'Num', value: t.value, isInt: t.isInt, line: t.line };
      case 'str': next(); return { type: 'Str', value: t.value, line: t.line };
      case 'color': next(); return { type: 'Color', value: t.value, line: t.line };
      case 'id': next(); return { type: 'Ident', name: t.value, line: t.line };
      case 'kw':
        if (t.value === 'true' || t.value === 'false') { next(); return { type: 'Bool', value: t.value === 'true', line: t.line }; }
        if (t.value === 'by' || t.value === 'to' || t.value === 'in') { next(); return { type: 'Ident', name: t.value, line: t.line }; }
        if (t.value === 'if') return parseIf();
        if (t.value === 'for') return parseFor();
        if (t.value === 'while') return parseWhile();
        if (t.value === 'switch') return parseSwitch();
        break;
      case 'op':
        if (t.value === '(') {
          next();
          const e = parseExpr();
          expectOp(')');
          return { type: 'Paren', e, line: t.line };
        }
        if (t.value === '[') {
          next();
          const items = [];
          while (!isOp(']')) {
            items.push(parseExpr());
            if (isOp(',')) next();
            else if (!isOp(']')) err(`expected ',' or ']' but found '${peek().value}'`);
          }
          expectOp(']');
          return { type: 'Array', items, line: t.line };
        }
        break;
      default: break;
    }
    err(`unexpected '${t.type === 'nl' ? 'end of line' : t.value}'`, t);
  }

  return parseProgram();
}
