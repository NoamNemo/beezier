/** Writes a font from every starter, in every format, for scripts/check-fonts.py. Usage: node scripts/run.mjs scripts/sample-fonts.ts <folder> */
import '../tests/setup';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { newProject } from '../src/core/model/project';
import { ALL_SETS, SetId } from '../src/core/charsets';
import { buildFont } from '../src/core/font/export';
import { importFont } from '../src/core/font/import';
import { toWoff2 } from '../src/core/font/woff2';

const out = process.argv[3] ?? 'sample-fonts';
mkdirSync(out, { recursive: true });
const fonts: [string, string, string, SetId[]][] = [...['heebo', 'rubik', 'frank', 'secular', 'amatic', 'line'].map((id): [string, string, string, SetId[]] => [id, id, `Sample ${id}`, ALL_SETS]), ['only-english', 'rubik', 'Only English', ['english']], ['only-hebrew', 'frank', 'גופן לדוגמה', ['hebrew']]];
for (const [id, from, name, sets] of fonts) {
  const p = newProject(name, JSON.parse(readFileSync(new URL(`../public/starters/${from}.json`, import.meta.url), 'utf8')), 'round', sets);
  p.meta.designer = 'Sample Designer';
  if (id === 'line') { p.style.weight = 30; p.style.round = 10; p.meta.style = 'SemiBold'; }
  for (const f of ['otf', 'ttf'] as const) {
    const t = performance.now(), r = buildFont(p, f), ms = performance.now() - t;
    writeFileSync(`${out}/${id}.${f}`, r.data);
    let size = 0;
    if (f === 'ttf') { const z = await toWoff2(r.data); size = z.length; writeFileSync(`${out}/${id}.woff2`, z); }
    const back = importFont(r.data.buffer as ArrayBuffer, `${id}.${f}`);
    console.log(id, f, `${ms.toFixed(0)} ms`, `${r.data.length} bytes`, size ? `woff2 ${size} bytes` : '', `${r.chars.length} characters`, `${r.kernPairs} kerning pairs`, `reads back ${Object.values(back.glyphs).filter((g) => g.contours.length).length}`);
  }
}
