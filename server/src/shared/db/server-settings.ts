import type { Database } from "./schema.ts";
import type { Kysely } from "kysely";

export async function readServerSettings(db: Kysely<Database>): Promise<{ audioDays: number }> {
  return db.selectFrom("serverSettings").select("audioDays").executeTakeFirstOrThrow();
}
