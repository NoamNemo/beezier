import { useRef, useState } from 'react';
import { useApp } from '../store/app';
import { useText } from '../store/engine';
import type { Placed } from '../core/text';
import { useSize } from './common';

/** Text set in the font being made. */
export function TextView({ text, size, lineHeight = 1.25, pick, picked, label = 'Text in your font' }: { text: string; size: number; lineHeight?: number; pick?: (g: Placed, side: boolean, x: number) => void; picked?: { i: number; side: boolean } | null; label?: string }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(600), pad = 18;
  useSize(box, setW);
  const max = Math.max(200, ((w - pad * 2) * 1000) / size), r = useText(text, max), m = useApp((s) => s.project!.metrics);
  const lh = 1000 * lineHeight, top = Math.max(m.asc, m.cap) + 260, h = ((r?.lines.length ?? 1) - 1) * lh + top - m.desc + 190;
  return (
    <div ref={box} className="preview" style={{ minHeight: size * 1.6 }}>
      {r && <svg viewBox={`${-(pad * 1000) / size} ${-top} ${(w * 1000) / size} ${h}`} style={{ height: (h * size) / 1000 }} role="img" aria-label={label}>
        {r.lines.map((l, k) => <g key={k} transform={`translate(${l.rtl ? max - l.width : 0} ${k * lh})`}>
          {l.glyphs.map((g, j) => <g key={g.i} transform={`translate(${g.x} 0)`}>
            {pick && <rect className={`hit ${picked && picked.i === g.i && !picked.side ? 'on' : ''}`} x={0} y={-top + 60} width={Math.max(40, g.adv)} height={lh - 40} onClick={() => pick(g, false, g.x)} />}
            <path d={r.paths[g.char]} pointerEvents="none" />
            {pick && g.pair && j > 0 && <rect className={`hit gap ${picked && picked.i === g.i && picked.side ? 'on' : ''}`} x={-g.kern / 2 - 55} y={-top + 60} width={110} height={lh - 40} onClick={() => pick(g, true, g.x)} />}
          </g>)}
        </g>)}
      </svg>}
    </div>
  );
}
