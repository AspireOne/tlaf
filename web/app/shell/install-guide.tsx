/** How to get the extension that records. Chromium browsers only take it by hand. */
export function InstallGuide() {
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 marker:text-muted-foreground">
      <li>
        <a
          href="/tlaf-extension.zip"
          download
          className="font-medium text-link underline-offset-4 hover:underline"
        >
          Stáhněte rozšíření
        </a>{" "}
        a rozbalte ho do složky, kterou si necháte.
      </li>
      <li>
        V Chromu nebo Brave otevřete{" "}
        <code className="rounded-sm bg-muted px-1.5 py-0.5 text-sm">chrome://extensions</code> a
        vpravo nahoře zapněte režim pro vývojáře.
      </li>
      <li>Klikněte na „Načíst rozbalené“ a vyberte tu složku.</li>
      <li>
        Připojte se k hovoru v Google Meet. Vlevo nahoře se objeví tlačítko Nahrávat. Pokud ne,
        obnovte stránku hovoru.
      </li>
    </ol>
  );
}
