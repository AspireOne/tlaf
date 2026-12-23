import { useId, useState } from "react";
import { toast } from "sonner";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { SettingsSection } from "@/shared/ui/settings-section";
import { Textarea } from "@/shared/ui/textarea";

import type { components } from "@generated/api/schema";

type NotePreferences = components["schemas"]["NotePreferences"];

/** What the notes of one's meetings follow: spelling and style. */
export function NotePreferencesCard() {
  const { data } = $api.useQuery("get", "/api/me/note-preferences");
  const [draft, setDraft] = useState<Partial<NotePreferences>>({});
  const save = $api.useMutation("put", "/api/me/note-preferences", {
    onSuccess: () => {
      setDraft({});
      toast.success("Uloženo. Platí pro všechny další zápisy.");
    },
  });
  const id = useId();
  const change = (changed: Partial<NotePreferences>) => setDraft({ ...draft, ...changed });
  return (
    <SettingsSection title="Zápisy" description="Podle toho se píšou zápisy z vašich schůzek.">
      <form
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
            placeholder="Piš stručně. U každého úkolu uveď termín, pokud zazněl."
            value={draft.noteInstructions ?? data?.noteInstructions ?? ""}
            onChange={(event) => change({ noteInstructions: event.target.value })}
          />
          <p id={`${id}-instructions-hint`} className="text-sm text-muted-foreground">
            Jak podrobně, jakým stylem a na co se zaměřit. Nemusíte vyplňovat nic.
          </p>
        </div>
        <Button
          type="submit"
          className="self-start"
          disabled={Object.keys(draft).length === 0 || save.isPending}
        >
          Uložit
        </Button>
      </form>
    </SettingsSection>
  );
}
