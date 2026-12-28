import { toast } from "sonner";

import { readField } from "@/features/accounts/lib/read-field";
import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { SettingsSection } from "@/shared/ui/settings-section";

import { FormField } from "./form-field";

/** One's own name. */
export function AccountCard({ name, email }: { name: string; email: string }) {
  const rename = $api.useMutation("put", "/api/me/name", {
    onSuccess: () => toast.success("Jméno je změněné"),
  });
  return (
    <SettingsSection title="Účet" description={`Přihlašujete se účtem Google ${email}.`}>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          rename.mutate({ body: { name: readField(new FormData(event.currentTarget), "name") } });
        }}
      >
        <div className="min-w-0 flex-1 basis-60">
          <FormField
            // Starts over with the saved name.
            key={name}
            label="Jméno a příjmení"
            name="name"
            autoComplete="name"
            maxLength={100}
            defaultValue={name}
          />
        </div>
        <Button type="submit" variant="outline" disabled={rename.isPending}>
          Změnit jméno
        </Button>
      </form>
    </SettingsSection>
  );
}
