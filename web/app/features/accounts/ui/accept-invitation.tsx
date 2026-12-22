import { settings } from "@tlaf/settings";

import { readField } from "@/features/accounts/lib/read-field";
import { $api } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";
import { Button } from "@/shared/ui/button";
import { LoadError } from "@/shared/ui/load-error";
import { PageSpinner } from "@/shared/ui/page-spinner";

import { AuthCard } from "./auth-card";
import { FormField } from "./form-field";

const { minPasswordLength } = settings.accounts;

export function AcceptInvitation({ token, onAccepted }: { token: string; onAccepted: () => void }) {
  const params = { path: { token } };
  const { data, error } = $api.useQuery("get", "/api/invitations/{token}", { params });
  const accept = $api.useMutation("post", "/api/invitations/{token}/accept", {
    meta: { inlineError: true },
    onSuccess: onAccepted,
  });

  if (data == null) return error == null ? <PageSpinner /> : <LoadError error={error} />;
  if (!data.valid && !accept.isSuccess) {
    return (
      <AuthCard
        title="Pozvánka už neplatí"
        intro="Každá pozvánka jde použít jen jednou a po týdnu vyprší. Požádejte o novou."
      >
        {null}
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title="Vytvořte si účet"
      intro="Tl;Af nahraje hovor v Google Meet a připraví z něj zápis."
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          accept.mutate({
            params,
            body: {
              name: readField(form, "name"),
              email: readField(form, "email"),
              password: readField(form, "password"),
            },
          });
        }}
      >
        <FormField label="Jméno a příjmení" name="name" autoComplete="name" maxLength={100} />
        <FormField label="E-mail" name="email" type="email" autoComplete="username" />
        <FormField
          label="Heslo"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={minPasswordLength}
          hint={`Aspoň ${minPasswordLength} znaků.`}
        />
        {accept.isError && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage(accept.error)}
          </p>
        )}
        <Button type="submit" size="lg" className="h-10" disabled={accept.isPending}>
          Vytvořit účet
        </Button>
      </form>
    </AuthCard>
  );
}
