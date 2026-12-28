// Booking documents, kept in this browser only. They are never uploaded, exported or read by the assistant.
export type Kept = { id: string; owner: string; name: string; type: string; size: number; at: string; data: Blob }
export const MAX_BYTES = 15_000_000
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('atlas-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' }).createIndex('owner', 'owner'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try { return await new Promise<T>((ok, no) => { const x = db.transaction('files', mode), r = f(x.objectStore('files')); x.oncomplete = () => ok(r.result); x.onerror = x.onabort = () => no(x.error) }) } finally { db.close() }
}
export const filesOf = (owner: string) => tx('readonly', (s) => s.index('owner').getAll(owner)) as Promise<Kept[]>
export const keep = (owner: string, f: File) => tx('readwrite', (s) => s.put({ id: crypto.randomUUID(), owner, name: f.name.slice(0, 160), type: f.type, size: f.size, at: new Date().toISOString(), data: f } satisfies Kept))
export const drop = (id: string) => tx('readwrite', (s) => s.delete(id))
