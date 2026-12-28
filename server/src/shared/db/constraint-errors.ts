import { SqliteError } from "better-sqlite3";

const UNIQUE_CODES = ["SQLITE_CONSTRAINT_UNIQUE", "SQLITE_CONSTRAINT_PRIMARYKEY"];

/** Whether SQLite rejected a statement because a value has to be unique. */
export const isUniqueViolation = (error: unknown): boolean =>
  error instanceof SqliteError && UNIQUE_CODES.includes(error.code);
