import {
  EllipsisIcon,
  LockIcon,
  LockOpenIcon,
  ShieldIcon,
  ShieldOffIcon,
  UserMinusIcon,
} from "lucide-react";
import { useState } from "react";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

import type { components } from "@generated/api/schema";

type Person = components["schemas"]["Person"];

/** What an administrator can do with somebody else's account. */
export function PersonMenu({ person }: { person: Person }) {
  const { id: userId, name, isAdmin, isActive } = person;
  const params = { path: { userId } };
  const [locking, setLocking] = useState<Person | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const setAdmin = $api.useMutation("put", "/api/users/{userId}/admin");
  const setActive = $api.useMutation("put", "/api/users/{userId}/active");
  const remove = $api.useMutation("delete", "/api/users/{userId}");
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-lg" aria-label={`Možnosti: ${name}`} />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem
            disabled={setAdmin.isPending}
            onClick={() => setAdmin.mutate({ params, body: { isAdmin: !isAdmin } })}
          >
            {isAdmin ? <ShieldOffIcon /> : <ShieldIcon />}
            {isAdmin ? "Odebrat roli správce" : "Udělat správcem"}
          </DropdownMenuItem>
          {isActive ? (
            <DropdownMenuItem onClick={() => setLocking(person)}>
              <LockIcon />
              Deaktivovat účet
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem
                disabled={setActive.isPending}
                onClick={() => setActive.mutate({ params, body: { isActive: true } })}
              >
                <LockOpenIcon />
                Aktivovat účet
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => setRemoving(person)}>
                <UserMinusIcon />
                Smazat účet
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        target={locking}
        onClose={() => setLocking(null)}
        title={`Deaktivovat účet? ${name}`}
        description="Všude se odhlásí a znovu se nepřihlásí. Schůzky i sdílené odkazy zůstanou a účet půjde kdykoli aktivovat."
        confirmLabel="Deaktivovat"
        onConfirm={() => setActive.mutateAsync({ params, body: { isActive: false } })}
      />
      <ConfirmDialog
        target={removing}
        onClose={() => setRemoving(null)}
        title={`Smazat účet? ${name}`}
        description="Smažou se i všechny jeho schůzky, nahrávky a sdílené odkazy. Nejde to vrátit."
        confirmLabel="Smazat účet"
        onConfirm={() => remove.mutateAsync({ params })}
      />
    </>
  );
}
