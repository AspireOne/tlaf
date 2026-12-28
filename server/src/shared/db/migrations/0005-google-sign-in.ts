import { sql, type Kysely } from "kysely";

/** Google replaces passwords and invitations. Existing accounts are found by their email. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table user drop column password_hash`.execute(db);
  await sql`alter table user add column google_id text`.execute(db);
  await sql`create unique index user_google on user (google_id)`.execute(db);
  await sql`drop table invitation`.execute(db);
  await sql`create table allowed_email (
    email text primary key not null,
    created_at text not null
  ) strict`.execute(db);
}
