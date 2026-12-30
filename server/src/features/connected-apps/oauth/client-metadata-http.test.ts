import { lookup } from "node:dns";

import { describe, expect, it, vi } from "vitest";

import { fetchClientMetadata } from "./client-metadata-http.ts";

vi.mock("node:dns", () => ({
  lookup: vi.fn((_host, _options, callback: (error: null, addresses: object[]) => void) => {
    callback(null, [
      { address: "100.64.0.1", family: 4 },
      { address: "fd00::1", family: 6 },
    ]);
  }),
}));

describe("client metadata HTTPS", () => {
  it("refuses a hostname when every address returned to the socket is private", async () => {
    await expect(fetchClientMetadata(new URL("https://client.example/oauth.json"))).rejects.toThrow(
      "Client metadata host has no public address",
    );
    expect(lookup).toHaveBeenCalledOnce();
  });

  it.each(["127.0.0.1", "100.64.0.1", "[::1]", "[::ffff:127.0.0.1]"])(
    "validates the literal IP %s even when there is no DNS lookup",
    async (host) => {
      await expect(fetchClientMetadata(new URL(`https://${host}/oauth.json`))).rejects.toThrow(
        "Client metadata requires a public address",
      );
    },
  );
});
