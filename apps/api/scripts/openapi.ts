// Writes docs/openapi.json from the shared contracts.
import { writeFileSync } from 'node:fs';
import { openapi } from '../src/openapi.js';

const out = new URL('../../../docs/openapi.json', import.meta.url);
writeFileSync(out, JSON.stringify(openapi(), null, 2) + '\n');
console.log('Wrote', out.pathname);
