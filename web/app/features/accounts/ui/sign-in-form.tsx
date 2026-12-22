import { readField } from "@/features/accounts/lib/read-field";
import { $api } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";
import { Button } from "@/shared/ui/button";

import { AuthCard } from "./auth-card";
import { FormField } from "./form-field";

export function SignInForm({ onSignedIn }: { onSignedIn: () => void }) {
  const signIn = $api.useMutation("post", "/api/session", {
    meta: { inlineError: true },
    onSuccess: onSignedIn,
  });
  return (
    <AuthCard title="Přihlášení">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          signIn.mutate({
            body: { email: readField(form, "email"), password: readField(form, "password") },
          });
        }}
      >
        <FormField label="E-mail" name="email" type="email" autoComplete="username" />
        <FormField label="Heslo" name="password" type="password" autoComplete="current-password" />
        {signIn.isError && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage(signIn.error)}
          </p>
        )}
        <Button type="submit" size="lg" className="h-10" disabled={signIn.isPending}>
          Přihlásit se
        </Button>
      </form>
    </AuthCard>
  );
}
