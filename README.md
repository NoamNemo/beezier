<picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg"><img src="docs/logo-light.svg" alt="Beezier" width="480"></picture>

# Beezier: make your own font

Draw, trace or write letters, and turn them into a real font. Free, open source, and made for people who have never made a font before. It runs in the browser on phones, tablets and computers. There is no account and no upload: everything happens on your device, also without a connection.

| Set the thickness of every point | Read letters from paper | Choose your alphabets |
|---|---|---|
| ![An e drawn as one line with its own thickness at each point](docs/line-tool.png) | ![Letters read from a photographed page](docs/paper.png) | ![Start screen with English, European languages and Hebrew](docs/home.png) |

## Set it up

**Just use it.** Open **[noamnemo.github.io/beezier](https://noamnemo.github.io/beezier/)**. To keep it like an app, choose *Install* or *Add to Home Screen* in the browser menu. After the first visit it also works offline.

**Run it on your own computer.** You need [Node.js](https://nodejs.org) 22 or later and Git.

```sh
git clone https://github.com/NoamNemo/beezier.git
cd beezier
npm ci
npm run dev
```

Then open the address it prints, usually <http://localhost:5173>.

**Put your own copy online.** Fork this repository, open *Settings → Pages* and set *Source* to *GitHub Actions*. Then open *Actions* and run *Test and publish* once. After that, every change to `main` is tested and published by itself. For any other web host, run `npm run build` and upload the `dist` folder.

## Make your first font

1. **Choose your alphabets.** English is switched on. Add European languages or Hebrew, or switch English off for a Hebrew-only font.
2. **Choose how to start.** Change a ready-made alphabet, draw on screen, open a font you have, or write on paper.
3. **On paper:** open *Paper*, save the pages of your alphabet, print them at 100% and fill them in with a dark felt-tip. Photograph each page and choose *Take photo*. You see every letter before it is added.
4. **Adjust.** *Style* changes thickness, roundness and spacing of all letters at once. Tap a letter to change only that one.
5. **Try it and finish.** Type something in *Try it*, then open *Finish*, fix what it points out, and download the OTF file. *Finish* also explains how to install it.

Your fonts are stored in this browser, on this device. Download a backup from *Finish* now and then.

## What it does

- **Separate alphabets.** English, European languages (é, ñ, ü, ß and many more) and Hebrew, each with its own printable pages. Use one or combine them, and change your mind later: drawings of an alphabet you switch off are kept. Any other single character can be added by hand.
- **Ready-made starting points.** Six complete alphabets made from open source fonts, or your own OTF, TTF or WOFF2 file.
- **Drawing.** Brush, line, pen, shapes and knife, with snapping, a magnifier for fingers, pinch zoom and undo. Every point can be straight, a curve, or a corner where a curve ends and a new side begins.
- **Guide lines.** Move the heights of the font and add level, upright or slanted lines of your own. Points snap to them in every letter, so all letters match.
- **Preview in your own words.** While you draw a letter, the corner of the screen shows it in a word you choose.
- **Thickness and roundness anywhere.** Every point of a line has its own thickness, and every corner its own roundness. Font-wide sliders change all letters at once and never destroy the drawing.
- **Tracing.** Photos of letters become clean curves with [Potrace](https://potrace.sourceforge.net/), on your device. No AI service is involved.
- **Paper template.** Tilted pages, shadows and scans are handled, and plain paper without the template works too.
- **Spacing and kerning** are automatic and can be adjusted by hand.
- **Fonts that work.** A check explains problems in plain words and offers a fix. Save as OTF, TTF or WOFF2, or one letter as SVG.

## Planned features

These are not built yet.

- **More alphabets**
  - Arabic (also for Persian and Urdu), Cyrillic, Greek, Chinese, Japanese, Korean and Thai
  - More Asian languages: Hindi and Marathi (Devanagari), Bengali, Punjabi, Gujarati, Tamil, Telugu, Vietnamese, Burmese, Khmer
  - More African languages: Amharic and Tigrinya (Ethiopic), Hausa, Yoruba and Igbo (extended Latin), Berber (Tifinagh), N’Ko
- **More advanced symbols,** such as maths, arrows, fractions, small raised and lowered numbers, and more currencies
- **Letter variants:** several versions of a letter to choose from, and contextual variants that change by themselves next to certain letters, such as connected letters in handwriting and ligatures
- **Cloud saving,** to open your fonts on every device

Also not included yet: variable fonts, hinting and Hebrew vowel points. Ideas and bug reports are welcome under *Issues*.

## Your fonts are yours

Fonts you draw, trace or write belong to you, and you choose the licence. Letters that still come from a ready-made alphabet or an opened font keep that font's licence. For the ready-made alphabets that is the SIL Open Font License, and the credit is added for you.

## Working on the code

```sh
npm test             # shapes, tracing, alphabets, template and font files
npm run e2e          # the whole app in a browser, phone and computer
npm run fonts        # export sample fonts and check them (pip install fonttools brotli opentype-sanitizer)
npm run build        # the finished site, in dist/
```

The first `npm run e2e` on a new computer needs `npx playwright install chromium`.

| Folder | Contents |
|---|---|
| `src/core` | Shapes, tracing, alphabets, template and font files. No screen code. |
| `src/workers` | The same work, away from the main thread |
| `src/store` | Undo, saving, app state |
| `src/ui` | Screens and the letter editor |
| `scripts` | Builds the ready-made alphabets, the app icons and the licence list, and checks fonts |

A letter keeps the points as drawn. What you see and export is always computed from them: merge overlaps, then thickness, then roundness. Alphabets are defined in `src/core/charsets/index.ts`, and their printable pages in `src/core/template/layout.ts`.

## Licence

GPL-3.0-or-later, see [LICENSE](LICENSE). The open source fonts and libraries it is built on are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
