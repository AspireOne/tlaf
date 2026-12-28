import { statfs } from "node:fs/promises";

export type ReadDiskSpace = () => Promise<{ freeBytes: number; totalBytes: number }>;

/** Tells how full the disk with this directory is. */
export function createDiskSpaceReader(directory: string): ReadDiskSpace {
  return async () => {
    const { bavail, blocks, bsize } = await statfs(directory);
    return { freeBytes: bavail * bsize, totalBytes: blocks * bsize };
  };
}
