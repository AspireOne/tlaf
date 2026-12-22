import { useState } from "react";
import { toast } from "sonner";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { SettingsSection } from "@/shared/ui/settings-section";
import { Textarea } from "@/shared/ui/textarea";

/** Names and terms that summaries should spell right. */
export function GlossaryCard() {
  const { data } = $api.useQuery("get", "/api/me/glossary");
  const [draft, setDraft] = useState<string | null>(null);
  const save = $api.useMutation("put", "/api/me/glossary", {
    onSuccess: () => {
      setDraft(null);
      toast.success("Slovník je uložený");
    },
  });
  return (
    <SettingsSection
      title="Slovník"
      description="Jména, názvy projektů a zkratky, které v hovorech padají. Zápisy je pak píšou správně. Každý na vlastní řádek."
    >
      <form
        className="flex flex-col items-start gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft != null) save.mutate({ body: { glossary: draft } });
        }}
      >
        <Textarea
          aria-label="Slovník"
          rows={6}
          maxLength={5000}
          disabled={data == null}
          placeholder={
            "Ing. Dvořáková\nProjekt Aurora\nMDR (nařízení o zdravotnických prostředcích)"
          }
          value={draft ?? data?.glossary ?? ""}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" disabled={draft == null || save.isPending}>
          Uložit slovník
        </Button>
      </form>
    </SettingsSection>
  );
}
