/** Tiny request/response layer over postMessage. */
export type Methods = Record<string, (...a: any[]) => any>;
export function serve(m: Methods, ready: Promise<unknown> = Promise.resolve()) {
  self.addEventListener('message', async (e: MessageEvent) => {
    if (e.data?.t !== 'call') return;
    const { id, name, args } = e.data;
    try {
      await ready;
      const r = await m[name](...args), move: Transferable[] = [];
      if (r?.data instanceof Uint8Array) move.push(r.data.buffer);
      (self as unknown as Worker).postMessage({ t: 'done', id, r }, move);
    } catch (err) { (self as unknown as Worker).postMessage({ t: 'done', id, error: err instanceof Error ? err.message : String(err) }); }
  });
}
export class Remote {
  private wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  private n = 0;
  constructor(readonly worker: Worker, onMessage?: (d: any) => void) {
    worker.addEventListener('message', (e) => {
      if (e.data?.t !== 'done') return onMessage?.(e.data);
      const w = this.wait.get(e.data.id);
      this.wait.delete(e.data.id);
      if (e.data.error !== undefined) w?.no(new Error(e.data.error)); else w?.ok(e.data.r);
    });
    worker.addEventListener('error', (e) => { for (const w of this.wait.values()) w.no(new Error(e.message || 'Something went wrong in the background.')); this.wait.clear(); });
  }
  call<T>(name: string, args: unknown[] = [], move: Transferable[] = []): Promise<T> {
    const id = ++this.n;
    return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.worker.postMessage({ t: 'call', id, name, args }, move); });
  }
}
