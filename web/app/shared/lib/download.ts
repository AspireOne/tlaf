/** Characters Windows does not allow in file names. */
const FORBIDDEN = /[\\/:*?"<>|]/gu;

/** Saves something the page has, or something the server serves, as a file. */
export function download(name: string, source: { text: string } | { url: string }): void {
  const url = "url" in source ? source.url : URL.createObjectURL(new Blob([source.text]));
  const link = document.createElement("a");
  link.href = url;
  link.download = name.replaceAll(FORBIDDEN, " ");
  link.click();
  if ("text" in source) URL.revokeObjectURL(url);
}
