import { createFileRoute } from "@tanstack/react-router";

import { NotePreferencesCard } from "@/features/accounts/ui/note-preferences-card";
import { NotesPrompt } from "@/features/accounts/ui/notes-prompt";

export const Route = createFileRoute("/_app/settings/notes")({ component: NotesRoute });

function NotesRoute() {
  return (
    <>
      <NotePreferencesCard />
      <NotesPrompt />
    </>
  );
}
