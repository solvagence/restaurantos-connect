// Post-build hardening for the static bundle.
// 1. Obfuscates the JavaScript bundle (string array encoding + identifier mangling) so logic and copy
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

// Split bundles contain module imports and must remain module scripts. Vite's
// type="module" attributes and crossorigin attributes are intentionally retained.
