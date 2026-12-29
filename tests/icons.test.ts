import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('the app icon is the bee of the logo', () => {
  const logo = readFileSync('src/assets/logo.svg', 'utf8'), bee = /<g transform="translate\(0 [\s\S]*?<\/g>/.exec(logo)![0], icon = /href="\.\/(\w+\.svg)" type="image\/svg/.exec(readFileSync('index.html', 'utf8'))![1];
  // Fails after a change of the logo until scripts/build-icons.mjs has been run.
  expect(readFileSync(`public/${icon}`, 'utf8')).toContain(bee);
  const names = [...readFileSync('vite.config.ts', 'utf8').matchAll(/src: '([\w-]+\.png)'/g)].map((m) => m[1]);
  expect(names.length).toBe(3); for (const n of names) expect(existsSync(`public/${n}`), n).toBe(true);
});
