import { settings } from "@tlaf/settings";
import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { $api } from "@/shared/api/client";
import { formatDate, formatGigabytes } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import { SettingsSection } from "@/shared/ui/settings-section";
import { Skeleton } from "@/shared/ui/skeleton";

const REFRESH_MS = 30_000;
/** A few long meetings with several people fill this much. */
const LOW_DISK_BYTES = 5_000_000_000;
/** The server makes one a day, by the date in UTC. Yesterday's can still be the newest. */
const BACKUP_OVERDUE_MS = 2 * 24 * 60 * 60 * 1000;

/** Whether the server has all it needs, and what administrators can change about it. */
export function ServerSettings() {
  return (
    <>
      <SettingsSection
        title="Stav služeb"
        description="Když některá služba neodpovídá, nahrávky počkají a zpracují se samy, až bude zpátky."
      >
        <ServerStatus />
      </SettingsSection>
      <TranscriptionModel />
      {NOTES_MODELS.length > 1 && <NotesModel />}
      <AudioDays />
    </>
  );
}

function ServerStatus() {
  const { data } = $api.useQuery("get", "/api/server/status", undefined, {
    refetchInterval: REFRESH_MS,
  });
  if (data == null) return <Skeleton className="h-44" />;
  const { speechWorkerReady, languageModelReady, languageModelBalance, lastBackup } = data;
  return (
    <ul className="divide-y">
      <StatusRow label="Přepis řeči" isOk={speechWorkerReady}>
        {speechWorkerReady ? "běží" : "neodpovídá"}
      </StatusRow>
      <StatusRow label="Psaní zápisů (DeepSeek)" isOk={languageModelReady}>
        {languageModelReady ? "běží" : "neodpovídá, chybí kredit nebo neplatí klíč"}
        {languageModelBalance != null && `, zbývá ${languageModelBalance}`}
      </StatusRow>
      <StatusRow label="Místo na disku" isOk={data.freeDiskBytes > LOW_DISK_BYTES}>
        volných {formatGigabytes(data.freeDiskBytes)} z {formatGigabytes(data.totalDiskBytes)}
      </StatusRow>
      <StatusRow label="Záloha databáze" isOk={lastBackup != null && !isOverdue(lastBackup)}>
        {lastBackup == null ? "zatím žádná" : `poslední ${formatDate(lastBackup)}`}
        {lastBackup != null && isOverdue(lastBackup) && ", měla by být každý den"}
      </StatusRow>
    </ul>
  );
}

const isOverdue = (backup: string, now = Date.now()) =>
  now - new Date(backup).getTime() > BACKUP_OVERDUE_MS;

function StatusRow({
  label,
  isOk,
  children,
}: {
  label: string;
  isOk: boolean;
  children: React.ReactNode;
}) {
  const Icon = isOk ? CircleCheckIcon : CircleAlertIcon;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 first:pt-0 last:pb-0">
      <Icon
        aria-label={isOk ? "v pořádku" : "problém"}
        className={isOk ? "size-4 text-success" : "size-4 text-destructive"}
      />
      <span className="font-medium">{label}</span>
      <span className="text-sm text-muted-foreground sm:ml-auto">{children}</span>
    </li>
  );
}

const toOptions = <Id extends string>(models: readonly { id: Id; name: string }[]) =>
  models.map(({ id, name }) => ({ value: id, label: name }));

const NOTES_MODELS = toOptions(settings.summary.models);
const TRANSCRIPTION_MODELS = toOptions(settings.transcription.models);

function TranscriptionModel() {
  const { data, save } = useServerSettings();
  return (
    <SettingsSection
      title="Model pro přepis"
      description="Platí pro nové schůzky. U hotové schůzky ho vyberete při přegenerování přepisu."
    >
      {data != null && (
        <SegmentedControl
          label="Model pro přepis"
          options={TRANSCRIPTION_MODELS}
          value={data.transcriptionModel}
          onValueChange={(transcriptionModel) => save.mutate({ body: { transcriptionModel } })}
        />
      )}
    </SettingsSection>
  );
}

function NotesModel() {
  const { data, save } = useServerSettings();
  return (
    <SettingsSection
      title="Model, který píše zápisy"
      description="Platí pro nové a přegenerované zápisy všech lidí."
    >
      {data != null && (
        <SegmentedControl
          label="Model, který píše zápisy"
          options={NOTES_MODELS}
          value={data.notesModel}
          onValueChange={(notesModel) => save.mutate({ body: { notesModel } })}
        />
      )}
    </SettingsSection>
  );
}

/** The settings, already with the change that is being saved. */
function useServerSettings() {
  const { data } = $api.useQuery("get", "/api/server/settings");
  const save = $api.useMutation("patch", "/api/server/settings", {
    onSuccess: () => toast.success("Uloženo"),
  });
  return { data: data && { ...data, ...(save.isPending && save.variables.body) }, save };
}

function AudioDays() {
  const { data } = $api.useQuery("get", "/api/server/settings");
  const [draft, setDraft] = useState<number | null>(null);
  const [shortening, setShortening] = useState<number | null>(null);
  const id = useId();
  const save = $api.useMutation("patch", "/api/server/settings", {
    onSuccess: () => {
      setDraft(null);
      toast.success("Uloženo");
    },
  });
  const saveDays = async (audioDays: number) => {
    await save.mutateAsync({ body: { audioDays } });
  };
  return (
    <>
      <SettingsSection
        title="Uchovávání zvuku"
        description="Starší zvuk se smaže všem. Přepisy a zápisy zůstávají napořád."
        action={
          <form
            className="flex items-center gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (draft == null || data == null) return;
              if (draft < data.audioDays) setShortening(draft);
              else void saveDays(draft).catch(() => undefined);
            }}
          >
            <Label htmlFor={id} className="sr-only">
              Kolik dní uchovávat zvuk
            </Label>
            <Input
              id={id}
              type="number"
              required
              min={1}
              max={3650}
              className="w-24 tabular-nums"
              disabled={data == null}
              // Saving ends by dropping the draft.
              readOnly={save.isPending}
              value={Number.isNaN(draft) ? "" : (draft ?? data?.audioDays ?? "")}
              onChange={(event) => setDraft(event.target.valueAsNumber)}
            />
            <span className="text-sm text-muted-foreground">dní</span>
            <Button
              type="submit"
              disabled={draft == null || draft === data?.audioDays || save.isPending}
            >
              Uložit
            </Button>
          </form>
        }
      />
      <ConfirmDialog
        target={shortening}
        onClose={() => setShortening(null)}
        title={() => "Smazat starší zvuk?"}
        description="Zvuk všech schůzek starších než nová doba se hned smaže, a to všem. Nejde to vrátit."
        confirmLabel="Zkrátit a smazat"
        onConfirm={saveDays}
      />
    </>
  );
}
