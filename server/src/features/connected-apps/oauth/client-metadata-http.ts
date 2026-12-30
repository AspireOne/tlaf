import { lookup } from "node:dns";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

import type { IncomingMessage } from "node:http";

const TIMEOUT_MS = 5000;
const MAX_BYTES = 64 * 1024;

// Exclude local, shared, reserved and special-purpose networks. For IPv6, start with
// global unicast space so IPv4-mapped addresses and translation prefixes are excluded too.
// https://www.iana.org/assignments/iana-ipv4-special-registry/
// https://www.iana.org/assignments/iana-ipv6-special-registry/
const excluded = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  excluded.addSubnet(network, bits, "ipv4");
}
for (const [network, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  excluded.addSubnet(network, bits, "ipv6");
}
const globalUnicast = new BlockList();
globalUnicast.addSubnet("2000::", 3, "ipv6");

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !excluded.check(address, "ipv4");
  return family === 6 && globalUnicast.check(address, "ipv6") && !excluded.check(address, "ipv6");
}

/** Give the socket only vetted DNS answers, so it never resolves the hostname again. */
const lookupPublicAddresses: LookupFunction = (hostname, options, done) => {
  lookup(hostname, { ...options, all: true }, (error, answers) => {
    if (error != null) {
      done(error, []);
      return;
    }
    const publicAnswers = answers.filter(({ address }) => isPublicAddress(address));
    const first = publicAnswers[0];
    if (first == null) {
      done(new Error("Client metadata host has no public address"), []);
      return;
    }
    if (options.all === true) done(null, publicAnswers);
    else done(null, first.address, first.family);
  });
};

/**
 * Reads the document in which an app describes itself. Its address comes from whoever wants to
 * connect the app, so it must not lead into the server's own network.
 */
export async function fetchClientMetadata(url: URL): Promise<string> {
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
    throw new Error("Client metadata requires an HTTPS URL without credentials");
  }
  // Node does not call the custom resolver for a literal IP.
  const host = url.hostname.replace(/^\[|\]$/gu, "");
  if (isIP(host) !== 0 && !isPublicAddress(host)) {
    throw new Error("Client metadata requires a public address");
  }

  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const request = https.get(
      url,
      {
        agent: false,
        lookup: lookupPublicAddresses,
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept: "application/json" },
      },
      resolve,
    );
    request.once("error", reject);
  });
  // get() sends a single request. A redirect is treated like any other non-success response.
  if (response.statusCode == null || response.statusCode < 200 || response.statusCode >= 300) {
    response.destroy();
    throw new Error(`HTTP ${response.statusCode ?? "unknown"}`);
  }

  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of response as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    if (bytes > MAX_BYTES) {
      response.destroy();
      throw new Error("The client metadata document is too large");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes).toString("utf8");
}
