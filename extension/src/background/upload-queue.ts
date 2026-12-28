import { createUploadSender, type UploadEvents, type UploadSender } from "./upload-sender.ts";
import { createUploadStore } from "./upload-store.ts";

import type { Take, Upload, UploadProblem } from "#/shared/messages.ts";

const RETRY_ALARM_PREFIX = "retry-uploads:";

export type Trouble = { server: string; problem: UploadProblem };

/**
 * Gets every upload to the server its take was started on. Each server has a sender of its own,
 * so that one which is down does not hold up the others.
 */
export function createUploadQueue(events: UploadEvents) {
  const store = createUploadStore();
  const senders = new Map<string, UploadSender>();
  let isResumed = false;

  function senderFor(server: string): UploadSender {
    const existing = senders.get(server);
    if (existing != null) return existing;
    const retryAlarm = `${RETRY_ALARM_PREFIX}${server}`;
    const sender = createUploadSender({ ...events, server, store, retryAlarm });
    senders.set(server, sender);
    return sender;
  }

  function send(server: string): void {
    if (isResumed) senderFor(server).send();
  }

  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (!name.startsWith(RETRY_ALARM_PREFIX)) return;
    void store.save().then(() => send(name.slice(RETRY_ALARM_PREFIX.length)));
  });

  return {
    /** Resolves once saving was tried, see `whenSafe`. */
    async add(upload: Upload): Promise<void> {
      await store.add(upload);
      // Otherwise the server would have been told about the start right away.
      if (upload.type === "start") senderFor(upload.server).expectOffline();
      send(upload.server);
      events.onChange();
    },
    whenSafe: store.whenSafe,
    /** Goes on with what an earlier run left behind, or what was in the way of. Nothing is sent
     * before the first call. */
    async resume(): Promise<void> {
      isResumed = true;
      for (const server of await store.servers()) send(server);
    },
    /** How many uploads wait, of one take or of all. */
    count: (takeId?: number) => store.count(takeId),
    /** The servers that uploads wait for. */
    servers: () => store.servers(),
    /** What stands in the way of one take. */
    problem: ({ server, takeId }: Take) => senderFor(server).problem(takeId),
    /** Every server that something keeps from getting its uploads. */
    troubles: (): Trouble[] =>
      [...senders].flatMap(([server, sender]) => {
        const problem = sender.problem();
        return problem == null ? [] : [{ server, problem }];
      }),
    async discard(server: string): Promise<void> {
      await store.discard(server);
      // Finds that nothing is left, and that nothing is in the way anymore.
      send(server);
    },
  };
}
