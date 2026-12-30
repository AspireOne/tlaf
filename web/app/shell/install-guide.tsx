import { buttonVariants } from "@/shared/ui/button";

import { INSTALL_URL, isFirefox } from "./use-extension";

/** How to get the extension that records, or to replace one that is too old. */
export function InstallGuide({
  isUpdate = false,
  isManual = false,
}: {
  isUpdate?: boolean;
  isManual?: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      {isUpdate && (
        <p>
          {isManual
            ? "Počkejte, až se odešlou všechny nahrávky, odeberte ho a nainstalujte znovu odsud. Pak ho bude prohlížeč aktualizovat sám."
            : "Prohlížeč rozšíření aktualizuje sám, obvykle do jednoho dne."}
          {isFirefox &&
            " Pokud jste ho kdysi přidali ručně ze souboru, počkejte, až se odešlou všechny nahrávky, odeberte ho a nainstalujte znovu odsud."}
        </p>
      )}
      <a
        href={INSTALL_URL}
        // Firefox stays on the page and asks there.
        target={isFirefox ? undefined : "_blank"}
        rel="noreferrer"
        className={buttonVariants()}
      >
        {isFirefox ? "Přidat do Firefoxu" : "Přidat z Internetového obchodu Chrome"}
      </a>
      <p className="text-sm text-muted-foreground">
        {isFirefox
          ? "Firefox se zeptá, jestli ho tato stránka smí nainstalovat a co smí dělat. Obojí potvrďte."
          : "Funguje i v Brave, Edge a dalších prohlížečích postavených na Chromiu."}{" "}
        Kartu s hovorem, pokud ji máte otevřenou, potom obnovte.
      </p>
    </div>
  );
}

/** Where to click to connect it, in Firefox. */
export function ToolbarHint() {
  return <p>Když ho máte, klikněte tady na této stránce na ikonu Tl;Af v liště Firefoxu.</p>;
}
