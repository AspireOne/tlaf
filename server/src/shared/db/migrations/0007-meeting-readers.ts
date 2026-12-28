import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`create table meeting_reader (
    meeting_id text not null references meeting (id) on delete cascade,
    user_id integer not null references user (id) on delete cascade,
    primary key (meeting_id, user_id)
  ) strict`.execute(db);
  await sql`create index meeting_reader_user on meeting_reader (user_id)`.execute(db);
}
