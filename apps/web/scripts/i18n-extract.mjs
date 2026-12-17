// Collects every translatable English source string: tx('…') calls in source + localised data fields.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
const traverse = _traverse.default || _traverse;
const root = new URL('../src/', import.meta.url).pathname;
const files = [];
const walk = (d) =>
  readdirSync(d).forEach((f) => {
    const p = join(d, f);
    statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(f) && files.push(p);
  });
walk(root);
const keys = new Set();
for (const f of files) {
  const ast = parse(readFileSync(f, 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
  traverse(ast, {
    ObjectProperty(p) {
      if (p.node.key.name !== 'chips') return;
      const arrays = (n) =>
        n.type === 'ArrayExpression'
          ? [n]
          : n.type === 'ConditionalExpression'
            ? [...arrays(n.consequent), ...arrays(n.alternate)]
            : [];
      arrays(p.node.value).forEach((arr) =>
        arr.elements.forEach((e) => e.type === 'StringLiteral' && keys.add(e.value)),
      );
    },
    CallExpression(p) {
      const c = p.node.callee;
      if (c.type !== 'Identifier') return;
      const a = p.node.arguments;
      if ((c.name === 'tx' || c.name === 'mark' || c.name === 'txParts') && a[0]?.type === 'StringLiteral')
        keys.add(a[0].value);
      if (c.name === 'txn') [a[1], a[2]].forEach((n) => n?.type === 'StringLiteral' && keys.add(n.value));
    },
  });
}
const data = await import(join(root, 'content/data.js'));
const legal = await import(join(root, 'content/legal.js'));
const add = (s) => typeof s === 'string' && /[A-Za-z]/.test(s) && keys.add(s);
data.MENU.forEach((d) => {
  add(d.name);
  add(d.desc);
  d.tags.forEach(add);
  d.portions.forEach(([l]) => add(l));
});
data.CATEGORIES.forEach((c) => add(c.label));
data.OFFERS.forEach((o) => {
  add(o.title);
  add(o.sub);
});
data.FLOORS.forEach((f) => {
  add(f.name);
  add(f.floor);
  add(f.desc);
});
data.ADDONS.forEach((a) => add(a.name));
data.RITUAL.forEach((r) => r.forEach(add));
data.FAQ.forEach((q) => q.forEach(add));
data.ANNOUNCEMENTS.forEach(add);
Object.values(data.ORDER_FLOWS).forEach((a) => a.forEach(add));
Object.values(data.COUPONS).forEach((c) => add(c.label));
[12, 23, 2].forEach((h) => add(data.openStatus(new Date(2026, 0, 1, h, h === 23 ? 10 : 0)).label));
add(data.BRAND.hours);
add(data.BRAND.address);
add(legal.MERCHANT.updated);
['legalName', 'address', 'gstin', 'fssai', 'email'].forEach((k) => add(legal.MERCHANT[k]));
['name', 'designation', 'hours', 'email'].forEach((k) => add(legal.MERCHANT.grievance[k]));
legal.LEGAL.forEach((l) => {
  add(l.title);
  l.body.forEach((b) => b.forEach(add));
});
const list = [...keys].sort();
writeFileSync(new URL('../src/i18n/en.keys.json', import.meta.url), JSON.stringify(list, null, 1));
console.log(list.length, 'strings');
