import type { SetId } from '../charsets';

/** All coordinates are in font units, y pointing up, baseline at y = 0. */
export interface Pt { x: number; y: number }
/** A point on an outline. Handles are absolute positions. */
export interface Node extends Pt {
  in?: Pt; out?: Pt; smooth?: boolean;
  /** Line thickness at this point. Absent = the line's own width. */
  w?: number;
  /** Roundness of this corner or line end, as a radius. Absent = automatic (line style and font-wide rounding). */
  r?: number;
}
/** flat = ends are cut parallel to the baseline, like classic printed letters. */
export type Cap = 'round' | 'flat' | 'butt';
export interface Stroke { width: number; cap: Cap }
export interface Contour {
  nodes: Node[];
  closed: boolean;
  /** auto: a shape inside another becomes a hole. */
  mode?: 'auto' | 'solid' | 'hole';
  /** When present the contour is a centre line that is drawn with a thickness. */
  stroke?: Stroke;
}
export interface Component {
  char: string;
  /** Manual nudge on top of the automatic placement. */
  dx: number; dy: number;
  role: 'base' | 'mark-top' | 'mark-bottom';
  /** Drop the dot of i/j so an accent can take its place. */
  stripDot?: boolean;
}
export interface RefImage { src: string; x: number; y: number; w: number; h: number; opacity: number }
export interface Glyph {
  char: string;
  contours: Contour[];
  components?: Component[];
  /** Own side bearings, at the default letter spacing. Absent = automatic spacing. */
  spacing?: { l: number; r: number };
  /** Per-letter adjustment added to the font-wide weight. */
  weight?: number;
  /** Per-letter replacement of the font-wide rounding. */
  round?: number;
  image?: RefImage;
  /** Key of the source this drawing started from. Gone once the letter is drawn, traced or written anew. */
  from?: string;
}
export interface Metrics { upm: number; asc: number; cap: number; xh: number; desc: number; /** Height of the Hebrew letters. */ heb: number }
/** A guide line of the user's own, behind the letters and used for snapping. */
export interface Guide {
  id: string; name: string;
  /** level: at a height. upright: at a place on the baseline. */
  kind: 'level' | 'upright'; at: number;
  /** Degrees that an upright line leans to the right. */
  slant?: number;
  /** The one letter that shows this line. Absent = every letter. */
  only?: string;
}
export interface Style {
  weight: number; round: number; roundOuter: boolean; roundInner: boolean;
  keepHeight: boolean; spacing: number; autoKern: boolean; space: number;
}
export interface Meta { family: string; style: string; designer: string; license: 'OFL' | 'CC0' | 'personal' | 'custom'; licenseText: string; version: string }
/** A font that some letters came from. Its credit and licence travel with the new font for as long as those letters are used. */
export interface Source { name: string; copyright: string; /** Absent = SIL Open Font License. */ license?: string }
export interface Project {
  format: 1; id: string; updated: number;
  meta: Meta; metrics: Metrics; style: Style;
  /** The alphabets this font has. Never empty. */
  sets: SetId[];
  /** Every character of the font: those of its alphabets, then the user's own. */
  order: string[];
  glyphs: Record<string, Glyph>;
  /** Drawings of alphabets that were switched off. They return when the alphabet does. */
  parked: Record<string, Glyph>;
  sources: Record<string, Source>;
  /** Manual kerning, keyed by the two characters. Overrides automatic kerning. */
  kerning: Record<string, number>;
  /** Characters of custom template pages, by page number offset. */
  customPages: string[][];
  /** The user's own guide lines. */
  guides?: Guide[];
  /** Words for the preview in the letter editor, one per line. Absent = automatic. */
  preview?: string;
}
export interface Bounds { x0: number; y0: number; x1: number; y1: number }
export type Warning = 'weight-limited' | 'boolean-failed';
export interface Outline {
  contours: Contour[]; advance: number; bounds: Bounds | null;
  /** Subtract from source x to get final x (before weight growth). */
  originX: number; lsb: number; rsb: number;
  thickness: number; warnings: Warning[];
}
