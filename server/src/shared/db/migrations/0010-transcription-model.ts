import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table server_settings
    add column transcription_model text not null default 'fluid-speech-pro'`.execute(db);
  // Nobody wrote down what transcribed the older meetings.
  await sql`alter table meeting add column transcription_model text`.execute(db);
}
