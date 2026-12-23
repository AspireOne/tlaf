import { settings } from "@tlaf/settings";
import { useRef } from "react";
import { toast } from "sonner";

import { readField } from "@/features/accounts/lib/read-field";
import { $api, ApiError } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";
import { Button } from "@/shared/ui/button";
import { SettingsSection } from "@/shared/ui/settings-section";

import { FormField } from "./form-field";

const { minPasswordLength } = settings.accounts;

/** One's own name and password. */
export function AccountCard({ name, email }: { name: string; email: string }) {
  const rename = $api.useMutation("put", "/api/me/name", {
    onSuccess: () => toast.success("Jméno je změněné"),
  });
  const passwordForm = useRef<HTMLFormElement>(null);
  const changePassword = $api.useMutation("put", "/api/me/password", {
    meta: { inlineError: true },
    onSuccess: () => {
      passwordForm.current?.reset();
      toast.success("Heslo je změněné. Ostatní prohlížeče jsou odhlášené.");
    },
  });
  return (
    <SettingsSection title="Účet" description={`Přihlašujete se e-mailem ${email}.`}>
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
        <Button type="submit" variant="outline" className="h-10" disabled={rename.isPending}>
          Změnit jméno
        </Button>
      </form>
      <form
        ref={passwordForm}
        className="mt-6 flex flex-col gap-4 border-t pt-6"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          changePassword.mutate({
            body: {
              currentPassword: readField(form, "currentPassword"),
              newPassword: readField(form, "newPassword"),
            },
          });
        }}
      >
        {/* Tells password managers which account this is. */}
        <input type="hidden" name="username" autoComplete="username" value={email} />
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <FormField
            label="Současné heslo"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
          />
          <FormField
            label="Nové heslo"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            minLength={minPasswordLength}
            hint={`Aspoň ${minPasswordLength} znaků.`}
          />
        </div>
        {changePassword.isError && (
          <p role="alert" className="text-sm text-destructive">
            {isWrongPassword(changePassword.error)
              ? "Současné heslo nesedí."
              : errorMessage(changePassword.error)}
          </p>
        )}
        <Button
          type="submit"
          variant="outline"
          className="self-start"
          disabled={changePassword.isPending}
        >
          Změnit heslo
        </Button>
      </form>
    </SettingsSection>
  );
}

const isWrongPassword = (error: unknown) =>
  error instanceof ApiError && error.code === "wrong_credentials";
