import { Loader2Icon, PlusIcon, SparklesIcon, XIcon } from "lucide-react";

import { matches } from "@/features/meetings/lib/search";
import { $api } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/combobox";
import { TooltipButton } from "@/shared/ui/tooltip-button";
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
        {isAlone && (
          <p className="text-muted-foreground">
            Kromě vás se sem zatím nikdo nepřihlásil. Pak půjde schůzku sdílet s konkrétními lidmi.
          </p>
        )}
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
        onValueChange={(person: Colleague | null) =>
          person != null && add.mutate({ params: { path: { meetingId, userId: person.id } } })
        }
        itemToStringLabel={({ name }: Colleague) => name}
        filter={({ name, email }: Colleague, search) => matches(`${name} ${email}`, search)}
        autoHighlight
      >
        <ComboboxInput aria-label="Přidat člověka" placeholder="Jméno nebo e-mail" />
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
      {readers.length > 0 && (
        // The padding also makes room for a pressed button, which moves down a little.
        <ul
          aria-label="Kdo schůzku vidí"
          className="flex max-h-64 flex-col gap-4 overflow-y-auto px-3 py-1"
        >
          {readers.map((person) => (
            <li key={person.id} className="flex items-center gap-3">
              <Person person={person} />
              <RemoveButton meetingId={meetingId} person={person} />
            </li>
          ))}
        </ul>
      )}
      {fromCall.length > 0 && (
        <div className="flex flex-col gap-3 rounded-lg bg-link-faint py-3">
          <h4 id="share-suggestions" className="flex items-center gap-2 px-3 font-medium text-link">
            <SparklesIcon aria-hidden className="size-4" />
            Návrhy podle jmen na schůzce
          </h4>
          <ul
            aria-labelledby="share-suggestions"
            className="flex max-h-64 flex-col gap-4 overflow-y-auto px-3 py-1"
          >
            {fromCall.map((person) => (
              <li key={person.id} className="flex items-center gap-3">
                <Person person={person} />
                <AddButton meetingId={meetingId} person={person} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

type RowButtonProps = { meetingId: string; person: Colleague };

// Each row saves on its own, so the others can be used meanwhile. It is pending until the list has
// been read again, when the row moves or goes away.
function AddButton({ meetingId, person: { id: userId, name } }: RowButtonProps) {
  const add = $api.useMutation("put", "/api/meetings/{meetingId}/readers/{userId}");
  return (
    <TooltipButton
      variant="default"
      className="rounded-full"
      label={`Přidat ${name}`}
      aria-busy={add.isPending}
      tooltip="Přidat"
      disabled={add.isPending}
      onClick={() => add.mutate({ params: { path: { meetingId, userId } } })}
    >
      {add.isPending ? <Loader2Icon className="animate-spin" /> : <PlusIcon strokeWidth={2.75} />}
    </TooltipButton>
  );
}

function RemoveButton({ meetingId, person: { id: userId, name } }: RowButtonProps) {
  const remove = $api.useMutation("delete", "/api/meetings/{meetingId}/readers/{userId}");
  return (
    <TooltipButton
      className="rounded-full text-destructive hover:text-destructive"
      label={`Odebrat ${name}`}
      aria-busy={remove.isPending}
      tooltip="Odebrat"
      disabled={remove.isPending}
      onClick={() => remove.mutate({ params: { path: { meetingId, userId } } })}
    >
      {remove.isPending ? <Loader2Icon className="animate-spin" /> : <XIcon strokeWidth={2.75} />}
    </TooltipButton>
  );
}

function Person({ person }: { person: Colleague }) {
  return (
    <>
      <UserAvatar user={person} size="lg" />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block truncate font-medium">{person.name}</span>
        <span className="block truncate text-muted-foreground">{person.email}</span>
      </span>
    </>
  );
}
