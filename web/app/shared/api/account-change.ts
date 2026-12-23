const channel = new BroadcastChannel("account");

/** Tells the app's other tabs that somebody signed in or out. */
export const announceAccountChange = () => channel.postMessage(null);

/** Reloads this tab when another one announces it: what it shows belongs to somebody else. */
export function reloadOnAccountChange(): void {
  channel.addEventListener("message", () => window.location.reload());
}
