import { DBSchema, IDBPDatabase, openDB } from 'idb';
import type { Project } from '../core/model/types';

export interface Entry { id: string; family: string; updated: number; letters: number; /** Ready-to-draw sample for the start screen. */ sample?: { d: string; w: number; h: number; base: number } }
interface Schema extends DBSchema { projects: { key: string; value: Project }; entries: { key: string; value: Entry }; settings: { key: string; value: unknown } }
let db: Promise<IDBPDatabase<Schema>> | null = null;
const open = () => (db ??= openDB<Schema>('beezier', 1, { upgrade(d) { d.createObjectStore('projects', { keyPath: 'id' }); d.createObjectStore('entries', { keyPath: 'id' }); d.createObjectStore('settings'); } }));
export async function saveProject(p: Project, e: Entry) {
  const t = (await open()).transaction(['projects', 'entries'], 'readwrite');
  await Promise.all([t.objectStore('projects').put(p), t.objectStore('entries').put(e), t.done]);
}
export const loadProject = async (id: string) => (await open()).get('projects', id);
export const listEntries = async () => (await (await open()).getAll('entries')).sort((a, b) => b.updated - a.updated);
export async function removeProject(id: string) {
  const t = (await open()).transaction(['projects', 'entries'], 'readwrite');
  await Promise.all([t.objectStore('projects').delete(id), t.objectStore('entries').delete(id), t.done]);
}
