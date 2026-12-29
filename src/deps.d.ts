declare module 'paper/dist/paper-core' { import paper from 'paper'; export default paper; }
declare module 'opentype.js' { const o: any; export const Font: any; export const Glyph: any; export const Path: any; export const parse: any; export default o; }
declare module 'clipper2-wasm/dist/es/clipper2z.js' { const f: (o?: any) => Promise<any>; export default f; }
declare module 'wawoff2/compress' { const f: (b: Uint8Array) => Promise<Uint8Array>; export default f; }
declare module 'wawoff2/decompress' { const f: (b: Uint8Array) => Promise<Uint8Array>; export default f; }
