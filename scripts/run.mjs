// Runs a TypeScript script with the project's own Vite, so no extra tool is needed.
import { runnerImport } from 'vite';
import { resolve } from 'node:path';
await runnerImport(resolve(process.argv[2]), { configFile: false, resolve: { alias: { 'opentype.js': resolve('node_modules/opentype.js/dist/opentype.mjs') } } });
