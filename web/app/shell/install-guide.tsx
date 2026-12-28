import { DOWNLOAD_URL, isFirefox } from "./use-extension";

/** How to get or update the extension that records. Browsers only take it by hand. */
export function InstallGuide({ isUpdate = false }: { isUpdate?: boolean }) {
  return isFirefox ? <FirefoxGuide /> : <ChromiumGuide isUpdate={isUpdate} />;
}

/** Firefox only keeps extensions that Mozilla has signed. Installing and updating is the same. */
function FirefoxGuide() {
  return (
    <>
      <ol className="flex list-decimal flex-col gap-2 pl-5 marker:text-muted-foreground">
        <li>
          <DownloadLink /> a nerozbalujte ho.
        </li>
        <li>
          Do adresního řádku zadejte <Address>about:debugging#/runtime/this-firefox</Address>
        </li>
        <li>Klikněte na „Načíst dočasný doplněk…“ a vyberte stažený soubor.</li>
        <li>Vraťte se sem. Kartu s hovorem, pokud ji máte otevřenou, obnovte.</li>
      </ol>
      <p className="mt-3 text-sm text-muted-foreground">
        Firefox takhle nainstalované rozšíření při svém zavření odebere. Zavřete ho proto, až se
        nahrávka odešle, a příště rozšíření načtěte znovu.
      </p>
    </>
  );
}

/** Where to click to connect it, in Firefox. */
export function ToolbarHint() {
  return <p>Když ho máte, klikněte tady na této stránce na ikonu Tl;Af v liště Firefoxu.</p>;
}

function ChromiumGuide({ isUpdate }: { isUpdate: boolean }) {
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 marker:text-muted-foreground">
      <li>
        <DownloadLink />{" "}
        {isUpdate
          ? "a rozbalte ho do stejné složky jako minule. Původní soubory přepište."
          : "a rozbalte ho do složky, kterou si necháte. Starší verzi v ní přepište."}
      </li>
      <li>
        V Chromu nebo Brave otevřete <Address>chrome://extensions</Address>
        {isUpdate
          ? " a u rozšíření Tl;Af klikněte na šipku do kruhu."
          : " a vpravo nahoře zapněte režim pro vývojáře."}
      </li>
      {!isUpdate && <li>Klikněte na „Načíst rozbalené“ a vyberte tu složku.</li>}
      <li>Vraťte se sem. Kartu s hovorem, pokud ji máte otevřenou, obnovte.</li>
    </ol>
  );
}

function DownloadLink() {
  return (
    <a
      href={DOWNLOAD_URL}
      download
      className="font-medium text-link underline-offset-4 hover:underline"
    >
      Stáhněte rozšíření
    </a>
  );
}

/** Pages cannot link to the browser's own ones, so people have to copy it. */
function Address({ children }: { children: string }) {
  return <code className="rounded-sm bg-muted px-1.5 py-0.5 text-sm">{children}</code>;
}
