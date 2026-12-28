import { settings } from "@tlaf/settings";

import type { Database } from "./schema.ts";
import type { Kysely } from "kysely";

const { summary, transcription } = settings;

export type NotesModel = (typeof summary.models)[number];
export type TranscriptionModel = (typeof transcription.models)[number];

export async function readServerSettings(db: Kysely<Database>): Promise<{
  audioDays: number;
  notesModel: NotesModel;
  transcriptionModel: TranscriptionModel;
}> {
  const { audioDays, notesModel, transcriptionModel } = await db
    .selectFrom("serverSettings")
    .select(["audioDays", "notesModel", "transcriptionModel"])
    .executeTakeFirstOrThrow();
  return {
    audioDays,
    notesModel: findNotesModel(notesModel),
    transcriptionModel: findTranscriptionModel(transcriptionModel),
  };
}

// An update of the app may have taken the chosen one off the list.

const findNotesModel = (id: string): NotesModel =>
  summary.models.find((model) => model.id === id) ?? summary.models[0];

export const findTranscriptionModel = (id: string | null): TranscriptionModel =>
  transcription.models.find((model) => model.id === id) ?? transcription.models[0];
