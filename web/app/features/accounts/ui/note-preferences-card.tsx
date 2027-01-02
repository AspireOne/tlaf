import { useBlocker } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { Label } from "@/shared/ui/label";
import { LoadError } from "@/shared/ui/load-error";
import { SettingsSection } from "@/shared/ui/settings-section";
import { Textarea } from "@/shared/ui/textarea";

import type { components } from "@generated/api/schema";

type NotePreferences = components["schemas"]["NotePreferences"];

/** What the notes of one's meetings follow: spelling and style. */
export function NotePreferencesCard() {
  const { data, error } = $api.useQuery("get", "/api/me/note-preferences");
  const [draft, setDraft] = useState<Partial<NotePreferences>>({});
  // Saving ends by dropping the draft, so nothing may be typed into it meanwhile.
  const save = $api.useMutation("put", "/api/me/note-preferences", {
    onSuccess: () => {
      setDraft({});
      toast.success("Uloženo");
    },
  });
  const id = useId();
  const isChanged =
    data != null &&
    ((draft.glossary ?? data.glossary) !== data.glossary ||
      (draft.noteInstructions ?? data.noteInstructions) !== data.noteInstructions);
  const leaving = useBlocker({
    // Signing out has already happened by the time it changes the page.
    shouldBlockFn: ({ next }) => isChanged && next.routeId !== "/sign-in",
    enableBeforeUnload: isChanged,
    withResolver: true,
  });
  const change = (changed: Partial<NotePreferences>) => setDraft({ ...draft, ...changed });
  return (
    <SettingsSection
      title="Zápisy"
      description="Podle toho se píšou zápisy z vašich schůzek."
      footer={
        <>
          Platí pro nové a přegenerované zápisy.
          <Button type="submit" form={id} disabled={!isChanged || save.isPending}>
            Uložit
          </Button>
        </>
      }
    >
      {data == null && error != null && <LoadError error={error} />}
      <form
        id={id}
        hidden={data == null && error != null}
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (data != null) save.mutate({ body: { ...data, ...draft } });
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-glossary`}>Slovník</Label>
          <Textarea
            id={`${id}-glossary`}
            aria-describedby={`${id}-glossary-hint`}
            rows={5}
            maxLength={5000}
            disabled={data == null}
            readOnly={save.isPending}
            placeholder={
              "Ing. Dvořáková\nProjekt Aurora\nMDR (nařízení o zdravotnických prostředcích)"
            }
            value={draft.glossary ?? data?.glossary ?? ""}
            onChange={(event) => change({ glossary: event.target.value })}
          />
          <p id={`${id}-glossary-hint`} className="text-sm text-muted-foreground">
            Jména, projekty a zkratky, které mají být v zápisech správně. Každé na vlastní řádek.
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-instructions`}>Vlastní pokyny</Label>
          <Textarea
            id={`${id}-instructions`}
            aria-describedby={`${id}-instructions-hint`}
            rows={3}
            maxLength={2000}
            disabled={data == null}
            readOnly={save.isPending}
            placeholder="Piš stručně. U každého akčního bodu uveď termín, pokud zazněl."
            value={draft.noteInstructions ?? data?.noteInstructions ?? ""}
            onChange={(event) => change({ noteInstructions: event.target.value })}
          />
          <p id={`${id}-instructions-hint`} className="text-sm text-muted-foreground">
            Jak podrobně, jakým stylem a na co se zaměřit. Nemusíte vyplňovat nic.
          </p>
        </div>
      </form>
      <ConfirmDialog
        target={leaving.status === "blocked" ? leaving : null}
        onClose={() => leaving.reset?.()}
        title="Zahodit neuložené změny?"
        description="Slovník nebo pokyny jste změnili, ale neuložili."
        confirmLabel="Zahodit změny"
        onConfirm={async ({ proceed }) => Promise.resolve(proceed())}
      />
    </SettingsSection>
  );
}
