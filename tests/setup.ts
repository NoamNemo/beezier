import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import factory from 'clipper2-wasm/dist/es/clipper2z.js';
import { initClipper } from '../src/core/geometry/clip';
const r = createRequire(import.meta.url);
await initClipper(factory as any, { wasmBinary: readFileSync(r.resolve('clipper2-wasm/dist/es/clipper2z.wasm')) });
// The Potrace build looks for these two when it notices Node; browsers skip that branch.
Object.assign(globalThis, { require: r, __dirname: process.cwd() });
