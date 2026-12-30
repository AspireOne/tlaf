import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`create table oauth_grant (
    id integer primary key autoincrement,
    user_id integer not null references user (id) on delete cascade,
    client_id text not null,
    client_name text not null,
    created_at text not null,
    last_used_at text
  ) strict`.execute(db);
  await sql`create index oauth_grant_user on oauth_grant (user_id)`.execute(db);
  await sql`create table oauth_code (
    code_hash text primary key not null,
    user_id integer not null references user (id) on delete cascade,
    client_id text not null,
    client_name text not null,
    redirect_uri text not null,
    code_challenge text not null,
    expires_at text not null,
    grant_id integer references oauth_grant (id) on delete cascade
  ) strict`.execute(db);
  await sql`create table oauth_token (
    token_hash text primary key not null,
    grant_id integer not null references oauth_grant (id) on delete cascade,
    kind text not null,
    expires_at text not null,
    used_at text
  ) strict`.execute(db);
  await sql`create index oauth_token_grant on oauth_token (grant_id)`.execute(db);
}
