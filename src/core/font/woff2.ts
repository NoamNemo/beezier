/** WOFF2 packing. Loaded only when needed: the compressor is large. Its result lives in memory that the next call reuses, hence the copies. */
export async function toWoff2(font: Uint8Array): Promise<Uint8Array> {
  const { default: compress } = await import('wawoff2/compress');
  return (await compress(font)).slice();
}
export async function fromWoff2(file: Uint8Array): Promise<Uint8Array> {
  const { default: decompress } = await import('wawoff2/decompress');
  return (await decompress(file)).slice();
}
