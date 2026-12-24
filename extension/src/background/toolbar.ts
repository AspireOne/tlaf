import { UPLOAD_PROBLEMS } from "#/shared/texts.ts";

import type { Trouble } from "./upload-queue.ts";

type Status = {
  /** The connected server, if any. */
  server: string | null;
  /** Whether the browser lets the extension talk to it. */
  isAllowed: boolean;
  isRecording: boolean;
  waiting: number;
  trouble: Trouble | null;
};

const CORAL = "#ff5a4f";
const AMBER = "#f5b44c";
const GREY = "#6b6d78";

/** The toolbar button tells what goes on in every tab, not only in the one that records. */
export async function showOnToolbar(status: Status): Promise<void> {
  const { text, color, title } = describe(status);
  await Promise.all([
    chrome.action.setBadgeText({ text }),
    chrome.action.setBadgeBackgroundColor({ color }),
    chrome.action.setBadgeTextColor({ color: color === AMBER ? "#1d1e24" : "#fff" }),
    chrome.action.setTitle({ title }),
  ]);
}

function describe({ server, isAllowed, isRecording, waiting, trouble }: Status) {
  const problem = trouble == null ? "" : ` ${UPLOAD_PROBLEMS[trouble.problem]}`;
  // Of another server than the one people know they use.
  const where = trouble == null || trouble.server === server ? "" : ` (${trouble.server})`;
  if (isRecording) {
    const color = trouble == null ? CORAL : AMBER;
    return { text: "REC", color, title: `Tl;Af nahrává hovor.${problem}${where}` };
  }
  if (trouble != null) return { text: "!", color: AMBER, title: `Tl;Af:${problem}${where}` };
  if (server == null) {
    const title = "Tl;Af ještě není připojené k serveru. Klikněte a připojte ho.";
    return { text: "!", color: AMBER, title };
  }
  if (!isAllowed) {
    const title = `Tl;Af nemá v prohlížeči přístup k ${server}. Klikněte a povolte ho.`;
    return { text: "!", color: AMBER, title };
  }
  if (waiting > 0) return { text: "↑", color: GREY, title: "Tl;Af odesílá nahrávku." };
  return { text: "", color: GREY, title: "Otevřít Tl;Af" };
}
