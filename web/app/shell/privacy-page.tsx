import { settings } from "@tlaf/settings";

import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Page, PageHeader } from "@/shared/ui/page";

import type { ReactNode } from "react";

/** What becomes of a recorded call. Everything here has to agree with what the app does. */
export function PrivacyPage() {
  return (
    <Page className="max-w-3xl">
      <PageHeader
        title="Zásady ochrany soukromí"
        description="Co Tl;Af nahrává, kam to ukládá a komu co posílá. Platí pro tento server."
      />
      <Section title="Co se nahrává">
        <p>
          Zvuk celého hovoru, tedy i ostatních účastníků. K tomu název a kód hovoru, jména, která
          Meet ukazuje, a kdy kdo mluvil. Obraz, sdílená obrazovka ani chat se nenahrávají.
        </p>
        <p>
          Nahrávání spouští kliknutím někdo z účastníků. Ostatním se v hovoru nic neukáže, proto jim
          to má říct ten, kdo nahrává.
        </p>
      </Section>
      <Section title="Kde to je">
        <p>
          Na tomto serveru. Na text zvuk přepisuje program, který k němu patří a který provozuje
          tentýž správce, ne cizí služba. Když server neodpovídá, nahrávka čeká v prohlížeči toho,
          kdo nahrával.
        </p>
        <p>
          O každém, kdo se přihlásil, server ukládá jméno, e-mail a číslo účtu Google. Přihlášení
          ověřuje Google.
        </p>
      </Section>
      <Section title="Co se posílá do DeepSeeku">
        <p>
          Zápis píše jazykový model služby DeepSeek, která běží mimo tento server. Dostane název
          schůzky, celý přepis se jmény mluvčích, slovníček a vlastní pokyny k zápisům toho, kdo
          nahrával. Zvuk ne.
        </p>
      </Section>
      <Section title="Kdo to vidí">
        <p>
          Kdo nahrával, lidé, které ke schůzce přidal, a podle nastavení odkazu i ti, kdo odkaz
          mají. Správci v aplikaci cizí schůzky neotevřou. Kdo se stará o samotný server, má ale
          přístup k uloženým souborům.
        </p>
      </Section>
      <Section title="Jak dlouho">
        <p>
          Zvuk se smaže sám po počtu dní, který nastavil správce. Bez jeho zásahu je to rok. Počítá
          se od chvíle, kdy na server dorazil poslední zvuk, a co ještě není přepsané, na přepis
          počká. Přepis a zápis zůstávají, dokud schůzku ten, kdo ji nahrál, nesmaže.
        </p>
      </Section>
      <Section title="Co udělá smazání">
        <p>
          Smazanou schůzku hned nikdo neotevře, ani odkazem. S účtem, který správce smaže, zmizí i
          všechny schůzky, které jsou v něm. Soubory se zvukem server maže vzápětí, a když se mu to
          nepodaří, zkouší to znovu.
        </p>
        <p>
          Přepis a zápis zůstanou ještě v denních zálohách databáze, kterých server drží posledních{" "}
          {settings.backup.keep}, a ve všech kopiích, které si správce uložil jinam. Co už dostal
          DeepSeek, Tl;Af smazat neumí.
        </p>
      </Section>
    </Page>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 leading-relaxed">{children}</CardContent>
    </Card>
  );
}
