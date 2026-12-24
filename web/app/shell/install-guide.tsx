import { DOWNLOAD_URL } from "./use-extension";

/** How to get or update the extension that records. Chromium browsers only take it by hand. */
export function InstallGuide({ isUpdate = false }: { isUpdate?: boolean }) {
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 marker:text-muted-foreground">
      <li>
        <a
          href={DOWNLOAD_URL}
          download
          className="font-medium text-link underline-offset-4 hover:underline"
        >
          Stáhněte rozšíření
        </a>{" "}
        {isUpdate
          ? "a rozbalte ho do stejné složky jako minule. Původní soubory přepište."
          : "a rozbalte ho do složky, kterou si necháte. Starší verzi v ní přepište."}
      </li>
      <li>
        V Chromu nebo Brave otevřete{" "}
        <code className="rounded-sm bg-muted px-1.5 py-0.5 text-sm">chrome://extensions</code>
        {isUpdate
          ? " a u rozšíření Tl;Af klikněte na šipku do kruhu."
          : " a vpravo nahoře zapněte režim pro vývojáře."}
      </li>
      {!isUpdate && <li>Klikněte na „Načíst rozbalené“ a vyberte tu složku.</li>}
      <li>Vraťte se sem. Kartu s hovorem, pokud ji máte otevřenou, obnovte.</li>
    </ol>
  );
}
