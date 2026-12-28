import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table server_settings
    add column notes_model text not null default 'deepseek-flash-high'`.execute(db);
}
