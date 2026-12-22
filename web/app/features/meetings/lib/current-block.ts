type Block = { startMs: number };

/** The index of the block that sounds at this moment: the last one that has started, or -1. */
export function findCurrentBlock(blocks: readonly Block[], currentMs: number): number {
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((blocks[middle]?.startMs ?? Infinity) <= currentMs) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}
