import { createHash, randomBytes } from "node:crypto";

/** An unguessable, URL-safe token. */
export function createToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Only hashes are stored, so a leaked database opens no session or invitation. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
