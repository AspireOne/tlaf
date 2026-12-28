/** An update cuts off a recording, and the bar in every open call then asks for a reload. */
const MEET = "https://meet.google.com/*";
/** Set while an update waits, so it is not forgotten when the browser stops the background. */
const UPDATE_ALARM = "install-update";
const CHECK_MINUTES = 1;

/**
 * Lets an update of the extension in only when no tab shows Meet or our own page, which it would
 * close, and the browser with it if that is the last tab. Firefox waits for this, or
 * for its own restart. Chromium also installs it by itself, but not while a recording is running.
 */
export function holdUpdatesDuringCalls(): void {
  chrome.runtime.onUpdateAvailable.addListener(({ version }) => {
    console.info("An update is ready:", version);
    void installWhenFree();
  });
  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === UPDATE_ALARM) void installWhenFree();
  });
  // The browser may have installed it without us.
  chrome.runtime.onInstalled.addListener(() => void chrome.alarms.clear(UPDATE_ALARM));
}

async function installWhenFree(): Promise<void> {
  // First, in case the browser stops the background in the middle.
  await chrome.alarms.create(UPDATE_ALARM, { periodInMinutes: CHECK_MINUTES });
  const calls = await chrome.tabs.query({ url: MEET });
  const ownPages = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
  if (calls.length > 0 || ownPages.length > 0) return;
  // Otherwise the new version would start with it and reload again.
  await chrome.alarms.clear(UPDATE_ALARM);
  chrome.runtime.reload();
}
