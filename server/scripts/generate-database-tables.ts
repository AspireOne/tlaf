// Writes the tables the migrations create to src/shared/db/tables.gen.ts, as Kysely types.
// src/shared/db/schema-check.ts compares the handwritten schema with them.
import { writeFileSync } from "node:fs";

import { createDatabase, IN_MEMORY_DATABASE } from "#/shared/db/database.ts";
import { migrateToLatest } from "#/shared/db/migrate.ts";

import type { ColumnMetadata } from "kysely";

const OUTPUT_PATH = new URL("../src/shared/db/tables.gen.ts", import.meta.url);

/** The types a strict SQLite table can declare, as better-sqlite3 returns them. */
const TYPES = new Map([
  ["integer", "number"],
  ["real", "number"],
  ["text", "string"],
  ["blob", "Uint8Array"],
]);

const db = createDatabase(IN_MEMORY_DATABASE);
await migrateToLatest(db);
const tables = await db.introspection.getTables();
await db.destroy();

const lines = tables
  .toSorted((a, b) => (a.name < b.name ? -1 : 1))
  .flatMap(({ name, columns }) => [
    `  ${toCamelCase(name)}: {`,
    ...columns.map((column) => `    ${toCamelCase(column.name)}: ${typeOf(column)};`),
    "  };",
  ]);

writeFileSync(
  OUTPUT_PATH,
  `// Generated from the migrations by \`pnpm --filter server db:generate\`. Do not edit.
import type { Generated } from "kysely";

export interface MigratedDatabase {
${lines.join("\n")}
}
`,
);
process.stdout.write(`Database tables written to ${OUTPUT_PATH.pathname}\n`);

function typeOf({
  name,
  dataType,
  isNullable,
  isAutoIncrementing,
  hasDefaultValue,
}: ColumnMetadata) {
  const type = TYPES.get(dataType.toLowerCase());
  if (type == null) throw new Error(`Column ${name} has an unexpected type: ${dataType}`);
  // SQLite reports its auto-incrementing keys as nullable, but fills them in.
  if (isAutoIncrementing) return `Generated<${type}>`;
  const valueType = isNullable ? `${type} | null` : type;
  return hasDefaultValue ? `Generated<${valueType}>` : valueType;
}

/** The names `CamelCasePlugin` gives them. */
function toCamelCase(name: string): string {
  return name.replaceAll(/_(\w)/gu, (_, letter: string) => letter.toUpperCase());
}
