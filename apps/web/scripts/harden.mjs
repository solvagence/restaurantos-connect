// Post-build hardening for the static bundle.
// 1. Makes dist/index.html work when opened directly from disk (classic deferred script, no CORS attributes).
// 2. Obfuscates the JavaScript bundle (string array encoding + identifier mangling) so logic and copy
//    are not human-readable in "view source" or DevTools. This is a deterrent, not encryption:
//    nothing secret may ever ship to the browser. Secrets, prices of record, OTP and payment logic
//    live on the server in production.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import JavaScriptObfuscator from 'javascript-obfuscator';

const dist = new URL('../dist/', import.meta.url).pathname;
const assets = join(dist, 'assets');

for (const f of readdirSync(assets).filter((n) => n.endsWith('.js'))) {
  const p = join(assets, f);
  const out = JavaScriptObfuscator.obfuscate(readFileSync(p, 'utf8'), {
    compact: true,
    target: 'browser',
    identifierNamesGenerator: 'hexadecimal',
    stringArray: true,
    stringArrayEncoding: ['base64'],
    stringArrayThreshold: 0.75,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    splitStrings: false,
    controlFlowFlattening: false, // keep runtime fast on budget phones
    deadCodeInjection: false,
    selfDefending: false,
    renameGlobals: false,
    transformObjectKeys: false,
    unicodeEscapeSequence: false,
    sourceMap: false,
  });
  writeFileSync(p, out.getObfuscatedCode());
  console.log(`hardened ${f}`);
}

for (const page of ['index.html', 'admin.html']) {
  const htmlPath = join(dist, page);
  const html = readFileSync(htmlPath, 'utf8')
    .replace(/<script type="module" crossorigin src=/g, '<script defer src=')
    .replace(/<link rel="stylesheet" crossorigin href=/g, '<link rel="stylesheet" href=');
  writeFileSync(htmlPath, html);
  console.log(`${page} patched`);
}
