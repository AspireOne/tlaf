import { openDB, type DBSchema, type IDBPDatabase } from "idb";

import type { Upload } from "#/shared/messages.ts";

interface UploadsSchema extends DBSchema {
  uploads: { key: number; value: Upload; indexes: { server: string; takeId: number } };
}

type Stored = {
  /** Later uploads have a higher one. */
  key: number;
  upload: Upload;
  remove: () => Promise<void>;
};

export type UploadStore = ReturnType<typeof createUploadStore>;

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

    /** Whether something for the server is only in memory because it could not be saved. */
    hasUnsaved: (server: string) => !isSaving && unsaved.some((upload) => upload.server === server),

    /** The server's oldest upload after the given key, without the takes to skip. */
    async findNext(
      server: string,
      after: number,
      skippedTakes: ReadonlyMap<number, unknown>,
    ): Promise<Stored | null> {
      try {
        const db = await openDatabase();
        const index = db.transaction("uploads").store.index("server");
        let cursor = await index.openCursor(server);
        // Straight there, without reading the audio in between.
        if (cursor != null && cursor.primaryKey <= after) {
          cursor = await cursor.continuePrimaryKey(server, after + 1);
        }
        if (cursor != null) {
          const { primaryKey: key, value } = cursor;
          return { key, upload: value, remove: () => db.delete("uploads", key) };
        }
      } catch (error) {
        console.error("Could not read the saved uploads", error);
      }
      // What is being saved right now will turn up in the database.
      const upload = isSaving
        ? null
        : unsaved.find((u) => u.server === server && !skippedTakes.has(u.takeId));
      if (upload == null) return null;
      return { key: after, upload, remove: () => Promise.resolve().then(() => forget(upload)) };
    },

    /** Whether the end of a take waits as well. */
    async hasEnd(takeId: number): Promise<boolean> {
      if (unsaved.some((upload) => upload.takeId === takeId && upload.type === "finish")) {
        return true;
      }
      try {
        const index = (await openDatabase()).transaction("uploads").store.index("takeId");
        const last = await index.openCursor(takeId, "prev");
        return last?.value.type === "finish";
      } catch (error) {
        console.error("Could not read whether a recording has ended", error);
        return false;
      }
    },

    /** The servers that uploads wait for. */
    async servers(): Promise<string[]> {
      const servers = new Set(unsaved.map(({ server }) => server));
      try {
        const index = (await openDatabase()).transaction("uploads").store.index("server");
        let cursor = await index.openKeyCursor(null, "nextunique");
        while (cursor != null) {
          servers.add(cursor.key);
          cursor = await cursor.continue();
        }
      } catch (error) {
        console.error("Could not read whom the saved uploads are for", error);
      }
      return [...servers];
    },

    /** Gives up everything that waits for the server. */
    async discard(server: string): Promise<void> {
      for (const upload of unsaved.filter((u) => u.server === server)) forget(upload);
      const transaction = (await openDatabase()).transaction("uploads", "readwrite");
      const keys = await transaction.store.index("server").getAllKeys(server);
      await Promise.all(keys.map((key) => transaction.store.delete(key)));
      await transaction.done;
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
  database ??= openDB<UploadsSchema>("tlaf", 1, {
    upgrade(db) {
      const uploads = db.createObjectStore("uploads", { autoIncrement: true });
      uploads.createIndex("server", "server");
      uploads.createIndex("takeId", "takeId");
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
