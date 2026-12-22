// Account help from the command line, for when nobody can sign in.
//
//   pnpm --filter server accounts invite                  a link that creates an administrator
//   pnpm --filter server accounts reset-password EMAIL    sets a new random password
import { randomBytes } from "node:crypto";
import { join } from "node:path";

import {
  createInvitation,
  invitationUrl,
  resetPassword,
} from "#/features/accounts/accounts-store.ts";
import { loadConfig } from "#/shared/config.ts";
import { createDatabase } from "#/shared/db/database.ts";
import { migrateToLatest } from "#/shared/db/migrate.ts";

const [command, email] = process.argv.slice(2);
const config = loadConfig();
const db = createDatabase(join(config.dataDir, "tlaf.sqlite"));
await migrateToLatest(db);

if (command === "invite") {
  const { token } = await createInvitation(db, Temporal.Now.instant(), { makesAdmin: true });
  process.stdout.write(`${invitationUrl(config.publicUrl, token)}\n`);
} else if (command === "reset-password" && email != null) {
  const password = randomBytes(12).toString("base64url");
  await resetPassword(db, email, password);
  process.stdout.write(`New password for ${email}: ${password}\n`);
} else {
  process.stderr.write("Usage: accounts invite | accounts reset-password EMAIL\n");
  process.exitCode = 1;
}
await db.destroy();
