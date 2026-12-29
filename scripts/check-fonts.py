"""Checks exported fonts with fontTools and the OpenType Sanitizer (the check that browsers run).

    npm run starters && node scripts/run.mjs scripts/sample-fonts.ts .fonts && python3 scripts/check-fonts.py .fonts
"""
import glob
import os
import sys

import ots
from fontTools.pens.areaPen import AreaPen
from fontTools.ttLib import TTFont

failed = 0
for path in sorted(glob.glob(os.path.join(sys.argv[1], '*.[otw]*'))):
    problems = []
    report = ots.sanitize(path, os.devnull, capture_output=True)
    if report.returncode or report.stderr.strip():
        problems.append('sanitizer: ' + report.stderr.decode()[:300].strip())
    font = TTFont(path)
    glyphs, letters = font.getGlyphSet(), font.getBestCmap()
    # Outer shapes run clockwise in TrueType outlines and counter-clockwise in OpenType ones.
    direction = -1 if 'glyf' in font else 1
    for code, name in letters.items():
        pen = AreaPen(glyphs)
        glyphs[name].draw(pen)
        if code not in (32, 160) and pen.value * direction < 200:
            problems.append(f'U+{code:04X} is empty or inside out')
    if 'GPOS' not in font:
        problems.append('no kerning')
    name, chars = os.path.basename(path), set(map(chr, letters))
    latin, hebrew, accents = chars >= set('AZaz'), chars >= set('אתםן'), chars >= set('éŁșĐ')
    if not chars >= set('09.,!?-') or [latin, hebrew, accents] != {'only-hebrew': [False, True, False], 'only-english': [True, False, False]}.get(name.split('.')[0], [True] * 3):
        problems.append(f'wrong characters: {len(letters)}')
    if len({str(font['name'].getDebugName(i)) for i in (1, 4)} & {'None', ''}):
        problems.append('no name')
    print(os.path.basename(path), f'{len(letters)} characters', 'OK' if not problems else problems[:5])
    failed += bool(problems)
sys.exit(1 if failed else 0)
