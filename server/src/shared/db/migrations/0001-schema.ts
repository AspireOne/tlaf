import { sql, type Kysely } from "kysely";

const TABLES = [
  sql`create table user (
    id integer primary key autoincrement,
    email text not null unique,
    name text not null,
    password_hash text not null,
    is_admin integer not null,
    glossary text not null default '',
    created_at text not null
  ) strict`,
  sql`create table session (
    token_hash text primary key not null,
    user_id integer not null references user (id) on delete cascade,
    expires_at text not null
  ) strict`,
  sql`create table invitation (
    token_hash text primary key not null,
    makes_admin integer not null,
    expires_at text not null
  ) strict`,
  sql`create table meeting (
    id text primary key not null,
    owner_id integer not null references user (id) on delete cascade,
    meet_code text not null,
    title text,
    status text not null,
    started_at text not null,
    duration_ms integer not null default 0,
    last_contact_at text not null,
    error text,
    overview text,
    topics text,
    share_token text not null unique,
    share_access text not null default 'none',
    has_playback integer not null default 0,
    audio_deleted_at text
  ) strict`,
  sql`create index meeting_owner on meeting (owner_id, started_at)`,
  // One recorder per call.
  sql`create unique index meeting_recording on meeting (meet_code) where status = 'recording'`,
  sql`create table take (
    id integer primary key autoincrement,
    meeting_id text not null references meeting (id) on delete cascade,
    offset_ms integer not null
  ) strict`,
  sql`create index take_meeting on take (meeting_id)`,
  sql`create table audio_chunk (
    take_id integer not null references take (id) on delete cascade,
    seq integer not null,
    meeting_id text not null references meeting (id) on delete cascade,
    channel text not null,
    start_ms integer not null,
    end_ms integer not null,
    primary key (take_id, seq)
  ) strict`,
  sql`create index audio_chunk_time on audio_chunk (meeting_id, channel, start_ms)`,
  sql`create table participant (
    meeting_id text not null references meeting (id) on delete cascade,
    device_id text not null,
    name text not null,
    primary key (meeting_id, device_id)
  ) strict`,
  sql`create table speaking_span (
    meeting_id text not null references meeting (id) on delete cascade,
    device_id text not null,
    start_ms integer not null,
    end_ms integer not null,
    primary key (meeting_id, device_id, start_ms)
  ) strict`,
  sql`create table channel_progress (
    meeting_id text not null references meeting (id) on delete cascade,
    channel text not null,
    transcribed_until_ms integer not null,
    primary key (meeting_id, channel)
  ) strict`,
  sql`create table segment (
    id integer primary key autoincrement,
    meeting_id text not null references meeting (id) on delete cascade,
    channel text not null,
    start_ms integer not null,
    end_ms integer not null,
    text text not null,
    search_text text not null,
    speaker text
  ) strict`,
  sql`create index segment_meeting on segment (meeting_id, start_ms)`,
  sql`create table action_item (
    id integer primary key autoincrement,
    meeting_id text not null references meeting (id) on delete cascade,
    text text not null,
    assignee text,
    at_ms integer not null,
    done integer not null default 0
  ) strict`,
  sql`create index action_item_meeting on action_item (meeting_id)`,
  sql`create table job (
    id integer primary key autoincrement,
    meeting_id text not null references meeting (id) on delete cascade,
    kind text not null,
    state text not null,
    attempts integer not null default 0,
    run_after text not null,
    unique (meeting_id, kind, state)
  ) strict`,
];

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.transaction().execute(async (trx) => {
    for (const table of TABLES) await table.execute(trx);
  });
}
