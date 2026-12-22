import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

/** OWASP's recommended scrypt cost: about 128 MB of memory for each check. */
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 };
const KEY_BYTES = 32;

/** Hashes a password as `salt:key`, both in base64url. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return `${salt.toString("base64url")}:${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":");
  if (salt == null || key == null) throw new Error("A stored password hash is malformed");
  const expected = Buffer.from(key, "base64url");
  return timingSafeEqual(await deriveKey(password, Buffer.from(salt, "base64url")), expected);
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  const options: ScryptOptions = COST;
  return new Promise((resolve, reject) => {
    // Typing the same character in another Unicode form must not change the password.
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, options, (error, key) => {
      if (error == null) resolve(key);
      else reject(error);
    });
  });
}
