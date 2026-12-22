import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await sql`alter table segment add column search_text text not null default ''`.execute(trx);
    const { rows } = await sql<{ id: number; text: string }>`select id, text from segment`.execute(
      trx,
    );
    for (const { id, text } of rows) {
      const plain = text
        .normalize("NFD")
        .replaceAll(/\p{Diacritic}/gu, "")
        .toLowerCase();
      await sql`update segment set search_text = ${plain} where id = ${id}`.execute(trx);
    }
  });
}
