// One-off codemod: routes user-visible strings through tx() for translation.
// - JSX text runs (merged with adjacent simple expressions into one template with {0},{1} placeholders)
// - human-facing JSX attributes (placeholder, aria-label, title, alt)
// - string/template literals used as JSX children or attribute values via conditionals
// - first argument of toast(), setErr()
// - human-looking string literals inside array literals (labels lists)
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
import _generate from '@babel/generator';
import * as t from '@babel/types';

const traverse = _traverse.default || _traverse;
const generate = _generate.default || _generate;
const HUMAN_ATTRS = new Set(['placeholder', 'aria-label', 'title', 'alt', 'label']);
const SKIP_ATTRS = new Set([
  'className',
  'key',
  'href',
  'id',
  'type',
  'name',
  'role',
  'autoComplete',
  'inputMode',
  'htmlFor',
  'src',
  'rel',
  'target',
  'd',
  'viewBox',
  'fill',
  'stroke',
  'dir',
  'lang',
  'width',
  'height',
  'loading',
  'decoding',
  'fetchpriority',
  'aria-haspopup',
  'aria-relevant',
  'value',
  'min',
  'max',
  'maxLength',
  'tabIndex',
  'kind',
  'icon',
  'style',
]);
const looksHuman = (s) =>
  /[A-Za-z]/.test(s) &&
  (/\s/.test(s.trim()) || /^[A-Z][a-z]/.test(s.trim()) || /[.!?…]$/.test(s.trim())) &&
  !/^[a-z0-9-]+$/.test(s.trim()) &&
  !/^(#|\.\/|https?:|[a-z-]+:)/.test(s.trim());
const txCall = (str, args = []) => t.callExpression(t.identifier('tx'), [t.stringLiteral(str), ...args]);
const isTx = (n) => t.isCallExpression(n) && t.isIdentifier(n.callee, { name: 'tx' });
const isTcall = (n) => t.isCallExpression(n) && t.isIdentifier(n.callee, { name: 't' });

function templateToTx(tl) {
  let s = '';
  const args = [];
  tl.quasis.forEach((q, i) => {
    s += q.value.cooked;
    if (i < tl.expressions.length) {
      s += `{${args.length}}`;
      args.push(tl.expressions[i]);
    }
  });
  return txCall(s, args);
}
function wrapLiteral(node) {
  if (t.isStringLiteral(node)) return looksHuman(node.value) ? txCall(node.value) : node;
  if (t.isTemplateLiteral(node)) {
    const raw = node.quasis.map((q) => q.value.cooked).join('');
    return /[A-Za-z]{2,}/.test(raw) ? templateToTx(node) : node;
  }
  if (t.isConditionalExpression(node)) {
    node.consequent = wrapLiteral(node.consequent);
    node.alternate = wrapLiteral(node.alternate);
    return node;
  }
  if (t.isLogicalExpression(node)) {
    node.right = wrapLiteral(node.right);
    return node;
  }
  return node;
}
const SIMPLE = (e) =>
  t.isIdentifier(e) ||
  t.isMemberExpression(e) ||
  t.isOptionalMemberExpression(e) ||
  (t.isCallExpression(e) && !isTx(e)) ||
  t.isTemplateLiteral(e) ||
  t.isBinaryExpression(e) ||
  t.isNumericLiteral(e);

function processChildren(children) {
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const hasText = run.some((c) => t.isJSXText(c) && /[A-Za-z]/.test(c.value));
    if (!hasText) {
      out.push(...run);
      run = [];
      return;
    }
    // collapse whitespace like JSX does, keep a single leading/trailing space marker
    let s = '';
    const args = [];
    run.forEach((c) => {
      if (t.isJSXText(c)) s += c.value.replace(/\s*\n\s*/g, ' ');
      else {
        s += `{${args.length}}`;
        args.push(c.expression);
      }
    });
    const lead = /^\s/.test(s) && out.length ? ' ' : '';
    const trail = /\s$/.test(s) ? ' ' : '';
    s = s.trim().replace(/\s+/g, ' ');
    if (lead) out.push(t.jsxText(' '));
    out.push(t.jsxExpressionContainer(txCall(s, args)));
    if (trail) out.push(t.jsxText(' '));
    run = [];
  };
  for (const c of children) {
    if (t.isJSXText(c)) run.push(c);
    else if (t.isJSXExpressionContainer(c) && !t.isJSXEmptyExpression(c.expression) && SIMPLE(c.expression))
      run.push(c);
    else {
      flush();
      out.push(c);
    }
  }
  flush();
  return out;
}

export function transform(code, { arrays = true } = {}) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx'] });
  traverse(ast, {
    JSXElement(p) {
      p.node.children = processChildren(p.node.children);
    },
    JSXFragment(p) {
      p.node.children = processChildren(p.node.children);
    },
    JSXAttribute(p) {
      const name = typeof p.node.name.name === 'string' ? p.node.name.name : '';
      if (SKIP_ATTRS.has(name) || name.startsWith('on') || name.startsWith('data-')) return;
      const v = p.node.value;
      if (HUMAN_ATTRS.has(name) && t.isStringLiteral(v) && /[A-Za-z]/.test(v.value)) {
        p.node.value = t.jsxExpressionContainer(txCall(v.value));
        return;
      }
      if (t.isJSXExpressionContainer(v) && HUMAN_ATTRS.has(name)) v.expression = wrapLiteral(v.expression);
    },
    JSXExpressionContainer(p) {
      if (t.isJSXAttribute(p.parent)) return;
      const e = p.node.expression;
      if (t.isConditionalExpression(e) || t.isLogicalExpression(e) || t.isStringLiteral(e))
        p.node.expression = wrapLiteral(e);
    },
    CallExpression(p) {
      const c = p.node.callee;
      if (t.isIdentifier(c) && ['toast', 'setErr'].includes(c.name) && p.node.arguments[0])
        p.node.arguments[0] = wrapLiteral(p.node.arguments[0]);
    },
    ArrayExpression(p) {
      if (!arrays) return;
      if (p.findParent((a) => isTx(a.node) || isTcall(a.node))) return;
      p.node.elements = p.node.elements.map((el) =>
        t.isStringLiteral(el) && looksHuman(el.value) ? txCall(el.value) : el,
      );
    },
  });
  return generate(ast, { retainLines: false, jsescOption: { minimal: true } }).code;
}

if (process.argv[2] && process.argv[2] !== '--engine') {
  for (const f of process.argv.slice(2)) {
    const src = readFileSync(f, 'utf8');
    let out = transform(src, { arrays: !f.includes('Assistant.jsx') });
    if (/\btx\(/.test(out) && !/import \{[^}]*\btx\b[^}]*\} from/.test(out)) {
      const depth = f.split('/src/')[1].split('/').length - 1;
      out = `import { tx } from '${depth ? '../'.repeat(depth) : './'}i18n/index.js';\n` + out;
    }
    writeFileSync(f, out);
    console.log('transformed', f);
  }
}

// assistant engine: wrap reply texts (object property `text`) and string pieces of concatenations
export function transformEngine(code) {
  const ast = parse(code, { sourceType: 'module' });
  const wrapDeep = (n) => {
    if (t.isBinaryExpression(n, { operator: '+' })) {
      n.left = wrapDeep(n.left);
      n.right = wrapDeep(n.right);
      return n;
    }
    if (t.isStringLiteral(n) && /[A-Za-z]{2,}/.test(n.value)) return txCall(n.value);
    return wrapLiteral(n);
  };
  traverse(ast, {
    ObjectProperty(p) {
      if (t.isIdentifier(p.node.key, { name: 'text' })) p.node.value = wrapDeep(p.node.value);
    },
    VariableDeclarator(p) {
      if (t.isIdentifier(p.node.id, { name: 'HELP' })) p.node.init = wrapDeep(p.node.init);
    },
  });
  return generate(ast, { jsescOption: { minimal: true } }).code;
}
if (process.argv[2] === '--engine') {
  const f = process.argv[3];
  writeFileSync(f, `import { english, tx } from '../i18n/index.js';\n` + transformEngine(readFileSync(f, 'utf8')));
  console.log('engine transformed');
}
