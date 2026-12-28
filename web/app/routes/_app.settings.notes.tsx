import { createFileRoute } from "@tanstack/react-router";

import { NotePreferencesCard } from "@/features/accounts/ui/note-preferences-card";

export const Route = createFileRoute("/_app/settings/notes")({ component: NotePreferencesCard });
