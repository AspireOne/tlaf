import { sql, type Kysely } from "kysely";

/** Raises the first default. A number an administrator chose stays. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`update server_settings set audio_days = 365 where audio_days = 30`.execute(db);
}
