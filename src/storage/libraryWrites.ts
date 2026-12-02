import { SqlDb } from './sqlDb';

// Library mutations share a queue so a note save, a document change, and a Space deletion
// each read the records written by the preceding operation.
const tails = new WeakMap<SqlDb, Promise<unknown>>();

export function queueLibraryWrite<T>(db: SqlDb, run: () => Promise<T>): Promise<T> {
  const next = (tails.get(db) ?? Promise.resolve()).then(run);
  tails.set(db, next.catch(() => {}));
  return next;
}

export const waitForLibraryWrites = (db: SqlDb) => tails.get(db) ?? Promise.resolve();
