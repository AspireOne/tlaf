import { UPLOAD_PROBLEMS } from "#/shared/texts.ts";

import type { UploadProblem } from "#/shared/messages.ts";

type Status = { isRecording: boolean; waiting: number; problem: UploadProblem | null };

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

function describe({ isRecording, waiting, problem }: Status) {
  const trouble = problem == null ? "" : ` ${UPLOAD_PROBLEMS[problem]}`;
  const color = problem == null ? null : AMBER;
  if (isRecording) {
    return { text: "REC", color: color ?? CORAL, title: `Tl;Af nahrává hovor.${trouble}` };
  }
  if (waiting === 0) return { text: "", color: GREY, title: "Otevřít Tl;Af" };
  return problem == null
    ? { text: "↑", color: GREY, title: "Tl;Af odesílá nahrávku." }
    : { text: "!", color: AMBER, title: `Tl;Af:${trouble}` };
}
