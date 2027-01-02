import { CopyIcon, UnplugIcon } from "lucide-react";
import { toast } from "sonner";

import { $api } from "@/shared/api/client";
import { copyText } from "@/shared/lib/copy-text";
import { formatDate } from "@/shared/lib/format";
import { LoadError } from "@/shared/ui/load-error";
import { SettingsSection } from "@/shared/ui/settings-section";
import { Skeleton } from "@/shared/ui/skeleton";
import { TooltipButton } from "@/shared/ui/tooltip-button";

const EXAMPLES = [
  { text: "Co klientovi na poslední schůzce vadilo?" },
  { text: "Kdy jsme naposledy řešili ceny a na čem jsme se domluvili?" },
  {
    text: "Vytvoř v Teamworku úkoly z dnešní schůzky.",
    hint: "K tomu musí mít aplikace připojený i Teamwork.",
  },
];

/** The apps that read one's meetings, and how to connect another. */
export function ConnectedApps() {
  const address = `${globalThis.location.origin}/mcp`;
  return (
    <>
      <SettingsSection
        title="Připojené aplikace"
        description="Umí číst zápisy, přepisy a akční body ze schůzek, které vidíte vy. Nic nezmění."
      >
        <AppList />
      </SettingsSection>
      <SettingsSection
        title="Připojit další"
        description="Funguje v aplikacích s umělou inteligencí, které podporují MCP. Přihlásíte se v prohlížeči a přístup potvrdíte."
      >
        <dl className="flex flex-col gap-4">
          <Copyable
            label="Claude Code"
            text={`claude mcp add --transport http --scope user tlaf ${address}`}
            hint="Potom se přihlaste příkazem claude mcp login tlaf."
          />
          <Copyable label="Codex" text={`codex mcp add tlaf --url ${address}`} />
          <Copyable
            label="Ostatní"
            text={address}
            hint="Tuhle adresu vložte do nastavení aplikace. Aplikace na webu se dostanou jen na server, který je přístupný z internetu."
          />
        </dl>
      </SettingsSection>
      <SettingsSection
        title="Co jim můžete napsat"
        description="Pište vlastními slovy, schůzku si najdou samy. Když chcete jednu konkrétní, vložte na ni odkaz."
      >
        <ul className="flex flex-col gap-3">
          {EXAMPLES.map(({ text, hint }) => (
            <li key={text}>
              <q>{text}</q>
              {hint != null && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
            </li>
          ))}
        </ul>
      </SettingsSection>
    </>
  );
}

function AppList() {
  const { data: apps, error } = $api.useQuery("get", "/api/connected-apps");
  const disconnect = $api.useMutation("delete", "/api/connected-apps/{appId}");
  if (apps == null)
    return error == null ? <Skeleton className="h-12" /> : <LoadError error={error} />;
  if (apps.length === 0) return <p className="text-muted-foreground">Zatím žádná.</p>;
  return (
    <ul aria-label="Připojené aplikace" className="divide-y">
      {apps.map(({ id, name, host, createdAt, lastUsedAt }) => (
        <li key={id} className="flex items-center gap-3.5 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{name}</p>
            <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
              <span className="truncate">{host}</span>
              <span>Připojeno {formatDate(createdAt)}</span>
              <span>
                {lastUsedAt == null
                  ? "Zatím nepoužito"
                  : `Naposledy použito ${formatDate(lastUsedAt)}`}
              </span>
            </p>
          </div>
          <TooltipButton
            label={`Odpojit: ${name}`}
            tooltip="Odpojit"
            variant="ghost-destructive"
            size="icon-lg"
            disabled={disconnect.isPending}
            onClick={() => disconnect.mutate({ params: { path: { appId: id } } })}
          >
            <UnplugIcon />
          </TooltipButton>
        </li>
      ))}
    </ul>
  );
}

function Copyable({ label, text, hint }: { label: string; text: string; hint?: string }) {
  async function copy() {
    if (await copyText(text)) toast.success("Zkopírováno");
    else toast.error("Prohlížeč nedovolil kopírování. Označte text a zkopírujte ho ručně.");
  }
  return (
    <div>
      <dt className="font-medium">{label}</dt>
      <dd className="mt-1.5">
        <div className="flex items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-4">
          <code className="min-w-0 flex-1 text-sm wrap-anywhere">{text}</code>
          <TooltipButton
            label={`Zkopírovat: ${label}`}
            tooltip="Zkopírovat"
            onClick={() => void copy()}
          >
            <CopyIcon />
          </TooltipButton>
        </div>
        {hint != null && <p className="mt-1.5 text-sm text-muted-foreground">{hint}</p>}
      </dd>
    </div>
  );
}
