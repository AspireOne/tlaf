import { openDB, type DBSchema, type IDBPDatabase } from "idb";

import type { Upload } from "#/shared/messages.ts";

interface UploadsSchema extends DBSchema {
  uploads: { key: number; value: Upload; indexes: { takeId: number } };
}

type Stored = {
  /** Later uploads have a higher one. */
  key: number;
  upload: Upload;
  remove: () => Promise<void>;
};

/**
 * The uploads that wait, oldest first. They are in IndexedDB, so a restarted browser still has
 * them. When that fails, on a full disk for example, they stay in memory and can still be sent.
 */
export function createUploadStore() {
  const unsaved: Upload[] = [];
  /** Who waits for an upload to leave the memory. */
  const waiters = new Map<Upload, () => void>();
  let isSaving = false;
  let lastSave = Promise.resolve();

  /** One after another, which keeps the order. */
  const save = () => (lastSave = lastSave.then(saveAll));

  async function saveAll(): Promise<void> {
    isSaving = true;
    try {
      for (let next = unsaved[0]; next != null; next = unsaved[0]) {
        await (await openDatabase()).add("uploads", next);
        forget(next);
      }
    } catch (error) {
      console.error(`Could not save ${unsaved.length} uploads; keeping them in memory`, error);
    } finally {
      isSaving = false;
    }
  }

  function forget(upload: Upload): void {
    const index = unsaved.indexOf(upload);
    if (index >= 0) unsaved.splice(index, 1);
    waiters.get(upload)?.();
    waiters.delete(upload);
  }

  return {
    /** Resolves once saving was tried. On a full disk the upload stays in memory. */
    async add(upload: Upload): Promise<void> {
      unsaved.push(upload);
      await save();
    },

    /** Resolves once the upload does not depend on this script's memory: it is saved, or sent. */
    whenSafe: (upload: Upload) =>
      new Promise<void>((resolve) => {
        if (unsaved.includes(upload)) waiters.set(upload, resolve);
        else resolve();
      }),

    /** Tries again to save what is only in memory. */
    save,

    /** Whether something is only in memory because it could not be saved. */
    hasUnsaved: () => !isSaving && unsaved.length > 0,

    /** The oldest upload after the given key, without the takes to skip. */
    async findNext(after: number, skippedTakes: ReadonlySet<number>): Promise<Stored | null> {
      try {
        const db = await openDatabase();
        const range = IDBKeyRange.lowerBound(after, true);
        const cursor = await db.transaction("uploads").store.openCursor(range);
        if (cursor != null) {
          const { key, value } = cursor;
          return { key, upload: value, remove: () => db.delete("uploads", key) };
        }
      } catch (error) {
        console.error("Could not read the saved uploads", error);
      }
      // What is being saved right now will turn up in the database.
      const upload = isSaving ? null : unsaved.find(({ takeId }) => !skippedTakes.has(takeId));
      if (upload == null) return null;
      return { key: after, upload, remove: () => Promise.resolve().then(() => forget(upload)) };
    },

    /** How many uploads wait, of one take or of all. */
    async count(takeId?: number): Promise<number> {
      const inMemory = unsaved.filter((upload) => takeId == null || upload.takeId === takeId);
      try {
        const db = await openDatabase();
        const saved = await (takeId == null
          ? db.count("uploads")
          : db.countFromIndex("uploads", "takeId", takeId));
        return saved + inMemory.length;
      } catch (error) {
        console.error("Could not count the saved uploads", error);
        return inMemory.length;
      }
    },
  };
}

let database: Promise<IDBPDatabase<UploadsSchema>> | null = null;

/** Opened again after a failure: the disk may have space later. */
async function openDatabase(): Promise<IDBPDatabase<UploadsSchema>> {
  database ??= openDB<UploadsSchema>("tlaf", 2, {
    upgrade(db, oldVersion, _newVersion, transaction) {
      if (oldVersion < 1) db.createObjectStore("uploads", { autoIncrement: true });
      transaction.objectStore("uploads").createIndex("takeId", "takeId");
    },
    terminated: () => (database = null),
  });
  try {
    return await database;
  } catch (error) {
    database = null;
    throw error;
  }
}
