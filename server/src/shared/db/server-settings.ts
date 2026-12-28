import { settings } from "@tlaf/settings";

import type { Database } from "./schema.ts";
import type { Kysely } from "kysely";

const { models } = settings.summary;

export type NotesModel = (typeof models)[number];

export async function readServerSettings(
  db: Kysely<Database>,
): Promise<{ audioDays: number; notesModel: NotesModel }> {
  const { audioDays, notesModel } = await db
    .selectFrom("serverSettings")
    .select(["audioDays", "notesModel"])
    .executeTakeFirstOrThrow();
  return {
    audioDays,
    // An update of the app may have taken the chosen one off the list.
    notesModel: models.find(({ id }) => id === notesModel) ?? models[0],
  };
}
