import { expect, test } from "vitest";

import { isUnencrypted, parseServer } from "./server-address.ts";

test("an address is understood however people write it", () => {
  expect(parseServer(" tlaf.example.com ")).toBe("https://tlaf.example.com");
  expect(parseServer("https://tlaf.example.com/meetings/m1?t=5")).toBe("https://tlaf.example.com");
  // Without care, `localhost:` passes for a scheme.
  expect(parseServer("localhost:5300")).toBe("http://localhost:5300");
  expect(parseServer("localhost:443")).toBe("http://localhost:443");
  expect(parseServer("192.168.1.5:3300")).toBe("https://192.168.1.5:3300");
  expect(parseServer("http://192.168.1.5:3300")).toBe("http://192.168.1.5:3300");
  // What looks like the server is only a user name here.
  expect(parseServer("https://tlaf.example.com@evil.test")).toBe("https://evil.test");
});

test("what cannot be a server is refused", () => {
  for (const text of ["", "můj server", "ftp://example.com", "chrome://extensions"]) {
    expect(parseServer(text)).toBeNull();
  }
});

test("only plain http that leaves the computer is unencrypted", () => {
  expect(isUnencrypted("http://192.168.1.5:3300")).toBe(true);
  expect(isUnencrypted("http://localhost.example.com")).toBe(true);
  expect(isUnencrypted("http://localhost:3300")).toBe(false);
  expect(isUnencrypted("http://[::1]:3300")).toBe(false);
  expect(isUnencrypted("https://tlaf.example.com")).toBe(false);
});
