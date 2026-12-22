import type { Database } from "./schema.ts";
import type { MigratedDatabase } from "./tables.gen.ts";
import type { Insertable, Selectable } from "kysely";

/**
 * Compile-time proof that the handwritten schema matches the migrated database: the same tables
 * and columns, the same nullability, and the same columns optional on insert. An error here
 * names the difference; fix `./schema.ts` or the migration.
 */
export type SchemaCheck = [
  Extends<Selected<Database>, Selected<MigratedDatabase>>,
  Extends<Selected<MigratedDatabase>, Selected<Database>>,
  Extends<Inserted<Database>, Inserted<MigratedDatabase>>,
  Extends<Inserted<MigratedDatabase>, Inserted<Database>>,
];

type Extends<Actual extends Expected, Expected> = [Actual, Expected];

type Selected<Tables> = {
  [Table in keyof Tables]: Columns<Selectable<Tables[Table]>>;
};

type Inserted<Tables> = {
  [Table in keyof Tables]: Columns<Insertable<Tables[Table]>>;
};

/** The columns as SQLite stores them: a union of literals is plain text to the database. */
type Columns<Row> = { [Column in keyof Row]: Stored<Row[Column]> };

type Stored<Value> = Value extends string ? string : Value extends number ? number : Value;
