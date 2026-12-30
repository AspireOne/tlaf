import { useState } from "react";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { LoadError } from "@/shared/ui/load-error";
import { SettingsSection } from "@/shared/ui/settings-section";
import { Skeleton } from "@/shared/ui/skeleton";

/** What the model is told about writing notes, for reading only. */
export function NotesPrompt() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <SettingsSection
      title="Pokyny pro psaní zápisů"
      description="Co přesně dostane model ke každému přepisu. Tady se nedají změnit."
      action={
        <Button variant="outline" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? "Skrýt pokyny" : "Zobrazit pokyny"}
        </Button>
      }
    >
      {isOpen ? <NotesPromptText /> : null}
    </SettingsSection>
  );
}

function NotesPromptText() {
  const { data, error } = $api.useQuery("get", "/api/server/notes-prompt");
  if (data == null) {
    return error == null ? <Skeleton className="h-44" /> : <LoadError error={error} />;
  }
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-muted-foreground">
        Místo <code>{"{glossary}"}</code> a <code>{"{noteInstructions}"}</code> se doplní váš
        slovník a vlastní pokyny. Co nevyplníte, to se vynechá i s nadpisem.
      </p>
      <pre
        lang="en"
        className="rounded-lg bg-muted p-4 font-sans wrap-anywhere whitespace-pre-wrap"
      >
        {data.prompt}
      </pre>
    </div>
  );
}
