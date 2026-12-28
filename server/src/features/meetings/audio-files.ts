import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export type AudioFiles = ReturnType<typeof createAudioFiles>;

/** The recorded audio on disk: raw chunks (16-bit mono PCM) and the mix people play back. */
export function createAudioFiles(dataDir: string) {
  const root = join(dataDir, "audio");
  const directory = (meetingId: string) => join(root, meetingId);
  const chunkPath = (meetingId: string, takeId: number, seq: number) =>
    join(directory(meetingId), "chunks", `${takeId}-${seq}.pcm`);

  return {
    playbackPath: (meetingId: string) => join(directory(meetingId), "playback.m4a"),

    /** Whole or not at all: a half-written chunk must never be read as audio. */
    async writeChunk(meetingId: string, takeId: number, seq: number, pcm: Uint8Array) {
      const path = chunkPath(meetingId, takeId, seq);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.part`, pcm);
      await rename(`${path}.part`, path);
    },

    async deleteChunk(meetingId: string, takeId: number, seq: number) {
      await rm(chunkPath(meetingId, takeId, seq), { force: true });
    },

    async readChunk(meetingId: string, takeId: number, seq: number): Promise<Int16Array> {
      // Copied, because `readFile` may return a view that is not aligned to 2 bytes.
      const bytes = new Uint8Array(await readFile(chunkPath(meetingId, takeId, seq)));
      return new Int16Array(bytes.buffer, 0, bytes.length >> 1);
    },

    /** The IDs of all meetings that have files. */
    async listMeetings(): Promise<string[]> {
      await mkdir(root, { recursive: true });
      return readdir(root);
    },

    async deleteAll(meetingId: string) {
      await rm(directory(meetingId), { recursive: true, force: true });
    },
  };
}
