/** Whether the text is in the clipboard. Browsers may refuse, and have none on plain `http` pages. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
