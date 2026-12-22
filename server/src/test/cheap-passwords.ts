import { vi } from "vitest";

import type * as Crypto from "node:crypto";

type Callback = (error: Error | null, key: Buffer) => void;

// Hashing a password is slow on purpose, and almost every test signs somebody up.
vi.mock("node:crypto", async (importOriginal) => {
  const crypto = await importOriginal<typeof Crypto>();
  const scrypt = (
    password: Crypto.BinaryLike,
    salt: Crypto.BinaryLike,
    keyBytes: number,
    _cost: Crypto.ScryptOptions,
    callback: Callback,
  ) => {
    crypto.scrypt(password, salt, keyBytes, { N: 2 }, callback);
  };
  return { ...crypto, scrypt };
});
