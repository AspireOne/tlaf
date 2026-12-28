import { PlusIcon, XIcon } from "lucide-react";

import { matches } from "@/features/meetings/lib/search";
import { $api } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";
import { Button } from "@/shared/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/combobox";
import { UserAvatar } from "@/shared/ui/user-avatar";

import type { components } from "@generated/api/schema";

type Colleague = components["schemas"]["Colleague"];

/** The people who have the meeting among theirs, and adding more. */
export function ShareReaders({
  meetingId,
  readers,
}: {
  meetingId: string;
  readers: readonly Colleague[];
}) {
  const { data: colleagues, error } = $api.useQuery("get", "/api/meetings/{meetingId}/colleagues", {
    params: { path: { meetingId } },
  });
  const add = $api.useMutation("put", "/api/meetings/{meetingId}/readers/{userId}");
  const remove = $api.useMutation("delete", "/api/meetings/{meetingId}/readers/{userId}");
  const pathOf = ({ id: userId }: Colleague) => ({ params: { path: { meetingId, userId } } });

  const added = new Set(readers.map(({ id }) => id));
  const others = (colleagues ?? []).filter(({ id }) => !added.has(id));
  const isAlone = colleagues?.length === 0 && readers.length === 0;
  const fromCall = others.filter(({ wasInCall }) => wasInCall);
  return (
    <section aria-labelledby="share-readers" className="flex flex-col gap-3">
      <div>
        <h3 id="share-readers" className="font-medium">
          Lidé
        </h3>
        <p className="text-sm text-muted-foreground">
          {isAlone
            ? "Kromě vás se sem zatím nikdo nepřihlásil. Pak půjde schůzku sdílet s konkrétními lidmi."
            : "Schůzku uvidí mezi svými, jen ke čtení."}
        </p>
      </div>
      {error != null && (
        <p role="alert" className="text-sm text-destructive">
          Seznam lidí se nepodařilo načíst. {errorMessage(error)}
        </p>
      )}
      <Combobox
        items={others}
        disabled={isAlone}
        // Adds whoever is picked, and is ready for the next one.
        value={null}
        onValueChange={(person: Colleague | null) => person != null && add.mutate(pathOf(person))}
        itemToStringLabel={({ name }: Colleague) => name}
        filter={({ name, email }: Colleague, search) => matches(`${name} ${email}`, search)}
        autoHighlight
      >
        <ComboboxInput aria-label="Přidat člověka" placeholder="Přidat člověka" />
        <ComboboxContent>
          <ComboboxEmpty>
            Nikdo takový tu není. Přidat jde jen toho, kdo se už do Tl;Af přihlásil.
          </ComboboxEmpty>
          <ComboboxList>
            {(person: Colleague) => (
              // Not the whole field: the next name can be typed meanwhile.
              <ComboboxItem key={person.id} value={person} disabled={add.isPending}>
                <Person person={person} />
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {fromCall.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="mr-0.5 text-muted-foreground">Podle jména byli na schůzce:</span>
          {fromCall.map((person) => (
            <Button
              key={person.id}
              variant="outline"
              size="xs"
              aria-label={`Přidat ${person.name}`}
              title={person.email}
              disabled={add.isPending}
              onClick={() => add.mutate(pathOf(person))}
            >
              <PlusIcon />
              {person.name}
            </Button>
          ))}
        </div>
      )}
      {readers.length > 0 && (
        <ul aria-label="Kdo schůzku vidí" className="flex max-h-48 flex-col gap-1 overflow-y-auto">
          {readers.map((person) => (
            <li key={person.id} className="flex items-center gap-2.5 text-sm">
              <Person person={person} />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Odebrat ${person.name}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(pathOf(person))}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Person({ person }: { person: Colleague }) {
  return (
    <>
      <UserAvatar user={person} size="sm" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-medium">{person.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{person.email}</span>
      </span>
    </>
  );
}
