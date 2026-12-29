import { UserPlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { readField } from "@/features/accounts/lib/read-field";
import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import { FormField } from "./form-field";

/** Lets an administrator give somebody access. */
export function AddPersonDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const { data: access } = $api.useQuery("get", "/api/access");
  const allow = $api.useMutation("post", "/api/access/emails");
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger render={<Button />}>
        <UserPlusIcon />
        Přidat člověka
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Přidat člověka</DialogTitle>
          {access != null && <DialogDescription>{describeAccess(access.domain)}</DialogDescription>}
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const email = readField(new FormData(event.currentTarget), "email");
            allow.mutate(
              { body: { email } },
              {
                onSuccess: () => {
                  setIsOpen(false);
                  toast.success("Přidáno. Teď se může přihlásit.");
                },
              },
            );
          }}
        >
          <FormField
            label="E-mail účtu Google"
            name="email"
            type="email"
            autoComplete="off"
            placeholder="jmeno@gmail.com"
            readOnly={allow.isPending}
            action={
              <Button type="submit" disabled={allow.isPending}>
                Přidat
              </Button>
            }
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}

const describeAccess = (domain: string | null) =>
  domain == null
    ? "Přihlásit se můžou jen lidé, které správce přidal."
    : `Každý z ${domain} se může přihlásit sám. Ostatní musí přidat správce.`;
