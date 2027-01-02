import { settings } from "@tlaf/settings";
import { CircleAlertIcon } from "lucide-react";

import { $api } from "@/shared/api/client";
import { formatDate } from "@/shared/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { LoadError } from "@/shared/ui/load-error";
import { Loading } from "@/shared/ui/loading";
import { Notice } from "@/shared/ui/notice";
import { Page, PageHeader } from "@/shared/ui/page";
import { Skeleton } from "@/shared/ui/skeleton";
import { ExternalLink } from "@/shared/ui/text-link";

import type { components } from "@generated/api/schema";
import type { ReactNode } from "react";

/** Change it with every change of what the text says. */
const LAST_CHANGED = "2027-01-02";

const DEEPSEEK_POLICY_URL = "https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html";
const GOOGLE_POLICY_URL = "https://policies.google.com/privacy?hl=cs";
const CZECH_AUTHORITY_URL = "https://uoou.gov.cz";

/**
 * The privacy policy of every Tl;Af server. The text says what the software does, so it has to
 * agree with it; who runs the server and how long audio is kept come from the server.
 */
export function PrivacyPage() {
  const { data: facts, error } = $api.useQuery("get", "/api/privacy");
  if (facts == null) return error == null ? <PrivacySkeleton /> : <LoadError error={error} />;
  const { operator, audioDays } = facts;
  return (
    <Page size="narrow">
      <PageHeader
        title="Zásady ochrany soukromí"
        description={`Jak se na tomto serveru Tl;Af zachází s osobními údaji. Poslední změna ${formatDate(LAST_CHANGED)}.`}
      />
      <OperatorSection operator={operator} />
      <Section title="Jaké údaje se zpracovávají">
        <p>
          <strong>O účastnících nahraného hovoru:</strong> zvuk celého hovoru, jména a označení
          zařízení z Google Meet, kdy kdo mluvil, název, kód a čas hovoru. Z toho vzniká přepis a
          zápis s akčními body. Obsahují všechno, co v hovoru zaznělo, tedy i údaje o lidech, kteří
          v něm nebyli. Obraz, sdílená obrazovka ani chat se nenahrávají.
        </p>
        <p>
          <strong>O lidech s účtem:</strong> jméno, e-mail, číslo účtu Google, adresa profilové
          fotky, datum prvního přihlášení, doba platnosti přihlášení, slovníček a vlastní pokyny k
          zápisům. O aplikacích, které si připojil, jejich název, adresa a kdy byly připojené a
          naposledy použité. Než se člověk poprvé přihlásí, může tu být uložený jeho e-mail, který
          přidal správce.
        </p>
        <p>
          <strong>V provozních záznamech serveru:</strong> čísla účtů a schůzek, co se s nimi dělo,
          a e-maily lidí, kterým správce přidal nebo odebral přístup nebo které server odmítl
          přihlásit.
        </p>
        <p>
          Mluvčí se poznávají podle toho, koho Meet zrovna ukazuje jako mluvícího. Otisky hlasu se
          nevytvářejí.
        </p>
      </Section>
      <Section title="Odkud údaje jsou">
        <p>
          Z hovoru v Google Meet. Nahrávání spouští kliknutím někdo z účastníků a záznam pořizuje
          rozšíření v jeho prohlížeči. Meet to ostatním neukáže, proto jim to má předem říct ten,
          kdo nahrává. Nechcete-li být nahráváni, řekněte mu to.
        </p>
        <p>
          Údaje o účtu předává při přihlášení Google. Bez nich se přihlásit nejde. Zbytek o sobě
          vyplňují lidé sami.
        </p>
      </Section>
      <Section title="Proč a na jakém základě">
        <p>
          Nahrávky, přepisy a zápisy slouží k tomu, aby se dalo dohledat, na čem se lidé v hovoru
          domluvili. Údaje o účtech a provozní záznamy jsou potřeba k tomu, aby aplikace fungovala a
          k datům se dostal jen ten, kdo má.
        </p>
        <p>
          Právním základem je v obou případech oprávněný zájem provozovatele a uživatelů na těchto
          účelech (čl. 6 odst. 1 písm. f GDPR). Pokud provozovatel pro některé hovory potřebuje
          souhlas, vyžádá si ho předem. Udělený souhlas můžete kdykoli odvolat.
        </p>
        <p>
          Zápis píše umělá inteligence a může se mýlit. Tl;Af podle něj o nikom nerozhoduje a údaje
          nepoužívá k reklamě ani ke sledování.
        </p>
      </Section>
      <Section title="Kdo údaje vidí">
        <p>
          Schůzku vidí ten, kdo ji nahrál, a lidé, které k ní přidal. Může ji také zpřístupnit
          odkazem, a to buď všem s účtem na tomto serveru, nebo komukoli. Kdo schůzku vidí, vidí i
          jména všech, kdo v hovoru byli, a může si přečíst zápis i přepis a pustit zvuk.
        </p>
        <p>
          Kdo má na tomto serveru účet, vidí jméno, e-mail, profilovou fotku a datum prvního
          přihlášení ostatních lidí s účtem a to, kdo z nich je správce.
        </p>
        <p>
          Správci v aplikaci cizí schůzky neotevřou. Kdo se stará o samotný server, má ale přístup k
          uloženým souborům, a to včetně firmy, u které server případně běží.
        </p>
        <p>
          Autoři Tl;Af k datům na tomto serveru přístup nemají a aplikace jim nic neposílá. To
          neplatí, pokud server sami provozují.
        </p>
      </Section>
      <Section title="Připojené aplikace">
        <p>
          Kdo má účet, může si k němu připojit aplikaci s umělou inteligencí, například Claude Code
          nebo ChatGPT. Ta pak čte název, čas, účastníky, zápis, přepis a akční body schůzek, které
          vidí on, a dostane je i ten, kdo ji provozuje. Zvuk nedostane a nic nezmění.
        </p>
        <p>
          Jak s údaji zachází, říkají zásady té aplikace. Kdo si ji připojil, ji může kdykoli
          odpojit v nastavení. Co už si přečetla, Tl;Af smazat neumí. Aplikace, která se{" "}
          {settings.connectedApps.unusedDays} dní ke schůzkám nepřipojila, přístup ztratí sama.
        </p>
      </Section>
      <Section title="Co se posílá do DeepSeeku">
        <p>
          Zvuk na text přepisuje program na straně provozovatele. Zápis ale píše jazykový model
          společnosti Hangzhou DeepSeek Artificial Intelligence Co., Ltd. Dostane název schůzky, kdy
          začala, její délku, celý přepis se jmény mluvčích a slovníček a pokyny toho, kdo nahrával.
          Zvuk ani e-maily z účtů nedostane.
        </p>
        <p>
          DeepSeek podle <ExternalLink href={DEEPSEEK_POLICY_URL}>svých zásad</ExternalLink> ukládá
          a zpracovává údaje v Číně. Evropská komise neuznala, že by Čína chránila osobní údaje
          srovnatelně s Evropskou unií. Podmínky DeepSeeku navíc nevylučují, že zaslaný text použije
          ke zlepšování svých modelů. Jaké záruky pro předání platí, vám na požádání sdělí
          provozovatel.
        </p>
      </Section>
      <Section title="Co se dozví Google">
        <p>
          Že se přihlašujete do této aplikace. Profilové fotky načítá váš prohlížeč přímo z Googlu,
          který přitom vidí vaši IP adresu. Nahrávky, přepisy ani zápisy Tl;Af Googlu neposílá. Jak
          Google s údaji zachází, píše ve{" "}
          <ExternalLink href={GOOGLE_POLICY_URL}>svých zásadách</ExternalLink>. Platí i pro samotný
          hovor v Meet.
        </p>
      </Section>
      <Section title="Jak dlouho se údaje uchovávají">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Zvuk</strong> se smaže sám po {audioDays} {audioDays === 1 ? "dni" : "dnech"} od
            chvíle, kdy na server dorazila jeho poslední část. Co ještě není přepsané, na přepis
            počká.
          </li>
          <li>
            <strong>Přepis a zápis</strong> zůstávají, dokud schůzku nesmaže ten, kdo ji nahrál,
            nebo dokud správce nesmaže jeho účet.
          </li>
          <li>
            <strong>Účet</strong> zůstává, dokud ho správce nesmaže. S ním zmizí i všechny schůzky,
            které jeho majitel nahrál. Deaktivovaný účet se jen nedá použít, údaje v něm zůstávají.
          </li>
          <li>
            <strong>Zálohy databáze</strong> vznikají jednou denně a server drží posledních{" "}
            {settings.backup.keep}. Smazaný přepis, zápis nebo účet v nich proto ještě několik dní
            zůstane. Zvuk v nich není.
          </li>
          <li>
            <strong>Provozní záznamy a kopie záloh jinde</strong> uchovává provozovatel. Jak dlouho,
            vám řekne on.
          </li>
        </ul>
        <p>Co už dostal DeepSeek, Tl;Af smazat neumí. Požádat o to může provozovatel.</p>
      </Section>
      <Section title="Co zůstává v prohlížeči">
        <p>
          Aplikace používá jen cookies nutné k přihlášení. <code>__Host-tlaf_session</code> platí{" "}
          {settings.accounts.sessionDays} dní a <code>__Host-tlaf_sign_in_…</code> nejvýš{" "}
          {settings.accounts.signInMinutes} minut během přihlašování.{" "}
          <code>__Host-tlaf_connect_…</code> platí nejvýš {settings.connectedApps.requestMinutes}{" "}
          minut, když připojujete aplikaci. Bez HTTPS se všechna jména používají bez předpony{" "}
          <code>__Host-</code>. Prohlížeč si také pamatuje zvolený vzhled a rychlost přehrávání.
        </p>
        <p>
          Rozšíření si pamatuje adresu serveru, číslo účtu, umístění své lišty a schůzky, na jejichž
          zápis se čeká. Části nahrávky ukládá v prohlížeči do chvíle, než je server převezme.
          Posílá je jen na server, ke kterému jste ho připojili.
        </p>
      </Section>
      <Section title="Jaká máte práva">
        <p>
          Můžete chtít vědět, jaké údaje o vás provozovatel má, a dostat jejich kopii. Můžete žádat
          o jejich opravu, výmaz nebo omezení zpracování a v případech, které stanoví GDPR, i o
          jejich přenos jinam.
        </p>
        <p>
          <strong>
            Proti zpracování založenému na oprávněném zájmu můžete kdykoli vznést námitku.
          </strong>
        </p>
        <p>
          Napište provozovateli. Odpovědět má do měsíce; ve složitých případech může lhůtu o dva
          měsíce prodloužit, ale musí vám to říct. Účet mít nemusíte. Pomůže, když uvedete, kdy
          hovor byl a kdo ho nahrával. Schůzku může rovnou smazat i ten, kdo ji nahrál.
        </p>
        <p>
          Stěžovat si můžete u úřadu pro ochranu osobních údajů v zemi, kde žijete, pracujete nebo
          kde k porušení došlo. V Česku je to{" "}
          <ExternalLink href={CZECH_AUTHORITY_URL}>Úřad pro ochranu osobních údajů</ExternalLink>,
          Pplk. Sochora 27, 170 00 Praha 7.
        </p>
      </Section>
    </Page>
  );
}

/** Holds the place of the text. */
function PrivacySkeleton() {
  return (
    <Loading>
      <Page size="narrow">
        <Skeleton className="h-10 w-4/5" />
        {["a", "b", "c"].map((key) => (
          <Card key={key}>
            <CardContent className="flex flex-col gap-4">
              <Skeleton className="h-6 w-2/5" />
              <Skeleton className="h-4" />
              <Skeleton className="h-4" />
              <Skeleton className="h-4 w-3/5" />
            </CardContent>
          </Card>
        ))}
      </Page>
    </Loading>
  );
}

function OperatorSection({
  operator,
}: {
  operator: components["schemas"]["PrivacyFacts"]["operator"];
}) {
  if (operator == null) {
    return (
      <Notice variant="destructive" icon={<CircleAlertIcon />} title="Provozovatel není uvedený">
        Bez něj tyto zásady nejsou úplné. Správce serveru ho doplní v jeho nastavení (OPERATOR_NAME
        a OPERATOR_EMAIL).
      </Notice>
    );
  }
  const { name, email } = operator;
  return (
    <Section title="Kdo za údaje odpovídá">
      <p>
        Správcem osobních údajů je provozovatel tohoto serveru: <strong>{name}</strong>. S dotazy a
        žádostmi pište na <ExternalLink href={`mailto:${email}`}>{email}</ExternalLink>.
      </p>
      <p>Tl;Af je program, který si každý provozuje sám. Tyto zásady platí jen pro tento server.</p>
    </Section>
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
