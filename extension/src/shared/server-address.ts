/** A Tl;Af server is known by its origin, such as `https://tlaf.example.com`. */

/** Reads what people type or paste. Null when it cannot be the address of a server. */
export function parseServer(text: string): string | null {
  const address = text.trim();
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//iu.test(address);
  const href = hasScheme ? address : `http://${address}`;
  if (!URL.canParse(href)) return null;
  const url = new URL(href);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  // Only on their own computer do people have no certificate as a rule.
  return hasScheme || isThisComputer(url) ? url.origin : new URL(`https://${address}`).origin;
}

/** Whether others on the way to the server could listen in on what is sent there. */
export function isUnencrypted(server: string): boolean {
  const url = new URL(server);
  return url.protocol === "http:" && !isThisComputer(url);
}

const isThisComputer = ({ hostname }: URL) =>
  /^(?:(?:.+\.)?localhost|127\.[\d.]+|\[::1\])$/u.test(hostname);

/** What the browser has to allow. Its patterns cannot name a port, so this covers all of them. */
export function accessTo(server: string): { origins: [string] } {
  const { protocol, hostname } = new URL(server);
  return { origins: [`${protocol}//${hostname}/*`] };
}

/** People can take the access back at any time, in the browser's own settings. */
export const hasAccess = (server: string) => chrome.permissions.contains(accessTo(server));
