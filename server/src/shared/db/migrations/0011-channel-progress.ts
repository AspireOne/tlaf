import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table channel_progress add column last_slice_end_ms integer not null default 0`.execute(
    db,
  );
}
