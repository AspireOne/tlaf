import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table user add column note_instructions text not null default ''`.execute(db);
  await sql`create table server_settings (
    id integer primary key not null check (id = 1),
    audio_days integer not null
  ) strict`.execute(db);
  await sql`insert into server_settings (id, audio_days) values (1, 30)`.execute(db);
}
