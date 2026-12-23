import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table job add column unavailable integer not null default 0`.execute(db);
}
