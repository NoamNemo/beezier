# Fonts and libraries in Beezier

The full licence texts are in [public/licenses.txt](public/licenses.txt), which is also part of the published site. `npm run licenses` rebuilds that file.

## Fonts

All are under the SIL Open Font License 1.1. The ready-made alphabets were changed into editable starting letters.

| Font | Used for |
|---|---|
| [Heebo](https://github.com/OdedEzer/heebo) | Ready-made alphabet, all text on the printed template |
| [Rubik](https://github.com/googlefonts/rubik) | Ready-made alphabet, text in the app |
| [Frank Ruhl Libre](https://github.com/fontef/frankruhllibre) | Ready-made alphabet |
| [Secular One](https://github.com/googlefonts/secular) | Ready-made alphabet |
| [Amatic SC](https://github.com/googlefonts/AmaticSC) | Ready-made alphabet |
| [Relief SingleLine](https://github.com/isdat-type/Relief-SingleLine) | Ready-made alphabet drawn with lines |
| [Mochiy Pop One](https://github.com/fontdasu/Mochiypop) | The Beezier logo: made thinner and rounder, and the bee's body is its z upside down |

## Libraries

| Library | Used for | Licence |
|---|---|---|
| Potrace, through esm-potrace-wasm | Tracing | GPL-2.0-or-later |
| Clipper2, through clipper2-wasm | Thickness, merging | BSL-1.0 |
| Paper.js | Combining and cutting shapes | MIT |
| opentype.js | Reading and writing fonts | MIT |
| wawoff2 | WOFF2 files | MIT |
| pdf-lib | Printable template | MIT |
| js-aruco2 (copied to `src/vendor`, turned into a module) | Finding the corners of a page | MIT, BSD |
| React, Zustand, idb, Workbox | App | MIT, ISC |
