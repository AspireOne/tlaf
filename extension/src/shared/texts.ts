import type { UploadProblem } from "./messages.ts";

/** What to do about uploads that wait. Short enough for the toolbar button's title. */
export const UPLOAD_PROBLEMS: Record<UploadProblem, string> = {
  offline: "Server neodpovídá. Nahrávka zatím čeká v prohlížeči.",
  "signed-out": "Nahrávka čeká v prohlížeči, až se přihlásíte do Tl;Af.",
  "no-access": "Nahrávka čeká, až rozšíření v prohlížeči povolíte přístup k serveru.",
  "other-account": "Nahrávka čeká v prohlížeči na účet, který ji pořídil.",
  refused:
    "Server nahrávku odmítl, nejspíš kvůli jiné verzi. Zůstává v prohlížeči, dokud neaktualizujete rozšíření nebo Tl;Af.",
  storage: "Nahrávku teď nejde odeslat a disk je plný. Uvolněte místo, jinak o její část přijdete.",
};
