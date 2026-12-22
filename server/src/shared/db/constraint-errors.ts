import { SqliteError } from "better-sqlite3";

type Constraint = "unique" | "foreign-key";

const CODES: Record<Constraint, readonly string[]> = {
  unique: ["SQLITE_CONSTRAINT_UNIQUE", "SQLITE_CONSTRAINT_PRIMARYKEY"],
  // `ON DELETE RESTRICT` reports as a trigger constraint; other foreign-key violations as
  // a foreign-key constraint.
  "foreign-key": ["SQLITE_CONSTRAINT_FOREIGNKEY", "SQLITE_CONSTRAINT_TRIGGER"],
};

/** Whether SQLite rejected a statement because of this kind of constraint. */
export function isConstraintError(error: unknown, constraint: Constraint): boolean {
  return error instanceof SqliteError && CODES[constraint].includes(error.code);
}
