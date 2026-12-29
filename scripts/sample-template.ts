/** Writes the printable template as PDF. Usage: node scripts/run.mjs scripts/sample-template.ts <folder> */
import '../tests/setup';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SETS } from '../src/core/template/layout';
import { templatePdf } from '../src/core/template/pdf';

const out = process.argv[3] ?? 'sample-template', load = (id: string) => JSON.parse(readFileSync(new URL(`../public/starters/${id}.json`, import.meta.url), 'utf8'));
mkdirSync(out, { recursive: true });
for (const set of SETS) for (const [paper, ghost] of [['a4', null], ['letter', load('line')]] as const) {
  const pages = [...set.pages, ...set.shared], name = `${set.id}-${paper}${ghost ? '-guided' : ''}`, pdf = await templatePdf({ pages, custom: [], paper, title: set.title, labels: load('heebo'), ghost });
  writeFileSync(`${out}/${name}.pdf`, pdf);
  console.log(name, pages.length, 'pages', pdf.length, 'bytes');
}
