// Stands in for the Tl;Af server in the browser tests.
import { createServer } from "node:http";

import { settings } from "@tlaf/settings";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";

const { id, connectionPage } = settings.extension;
/** Where the web app of a server leads people to connect the extension to it. */
export const connectionUrl = (address: string) =>
  `chrome-extension://${id}/${connectionPage}?server=${encodeURIComponent(address)}`;
export const COOKIE = "tlaf_session=secret";

type Request = { method: string; url: URL; cookie: string | undefined; body: Buffer };
type Answer = { status: number; json?: unknown; html?: string; location?: string };

/** Our server refusing a request. */
export const refusal = (status: number, code: string): Answer => ({
  status,
  json: { code, message: "" },
});

export const USER = { id: 1, name: "Anna Nová", email: "anna@example.com", isAdmin: false };

/** Stands in for the server, and for what is between it and the browser. */
export const server = {
  url: "",
  /** The same server under a second address, which passes for another server. */
  otherUrl: "",
  /** Every request that got a proper answer. */
  requests: [] as Request[],
  /** Answers instead of the server, when it returns something. */
  intercept: (_path: string, _origin: string): Answer | null => null,
  /** Until this resolves, nothing is answered. */
  hold: Promise.resolve(),
  /** What the server says about the recorded meeting. */
  meeting: {
    status: "transcribing",
    title: "Porada týmu" as string | null,
    hasNotes: false,
  },
};

function respond({ method, url }: Request): Answer {
  if (url.pathname === "/api/recordings") {
    const takes = new Set(starts().map(({ takeId }) => takeId));
    return { status: 201, json: { meetingId: `m${takes.size}`, userId: USER.id } };
  }
  if (url.pathname === "/api/health") return { status: 200, json: { status: "ok", app: "tlaf" } };
  if (url.pathname === "/api/me") return { status: 200, json: USER };
  if (url.pathname.endsWith("/finish")) return { status: 200, json: { discarded: false } };
  if (method === "GET") return { status: 200, json: server.meeting };
  return { status: 204 };
}

export const sent = (pattern: RegExp) =>
  server.requests.filter(({ url }) => pattern.test(url.pathname));

type Start = {
  takeId: number;
  meetCode: string;
  title: string | null;
  late: { ageMs: number; isOver: boolean; userId: number | null } | null;
};
export const starts = () =>
  sent(/\/recordings$/u).map(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- What the extension sends.
    ({ body }) => JSON.parse(String(body)) as Start,
  );
/** The number that the browser gave to a take, in the order of their starts. */
export function takeOf(index: number): number {
  const takeId = starts()[index]?.takeId;
  if (takeId == null) throw new Error(`There are only ${starts().length} starts`);
  return takeId;
}
export const uploads = () => sent(/\/audio\/\d+$/u);
export const finished = () => sent(/\/finish$/u);
export const eventually = (check: () => void | Promise<void>) =>
  vi.waitFor(check, { timeout: 25_000, interval: 200 });

/** The paths of the audio of a take, when nothing is missing or out of order. */
export const unbroken = (takeId = takeOf(0)) =>
  uploads().map((_, seq) => `/api/takes/${takeId}/audio/${seq}`);

const httpServer = createServer((incoming, response) => {
  const parts: Buffer[] = [];
  incoming.on("data", (part: Buffer) => parts.push(part));
  incoming.on("end", () => void answer());
  async function answer(): Promise<void> {
    await server.hold;
    const { method = "", headers } = incoming;
    const url = new URL(incoming.url ?? "/", `http://${headers.host ?? "localhost"}`);
    if (!url.pathname.startsWith("/api/")) {
      // The same cookie the real server sets when somebody signs in.
      response.setHeader("set-cookie", `${COOKIE}; HttpOnly; SameSite=Lax; Path=/`);
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(
        `<meta name="application-name" content="Tl;Af"><title>Tl;Af</title><a href="${connectionUrl(url.origin)}">Připojit rozšíření</a>`,
      );
      return;
    }
    const request = { method, url, cookie: headers.cookie, body: Buffer.concat(parts) };
    const intercepted = server.intercept(url.pathname, url.origin);
    if (intercepted == null) server.requests.push(request);
    const { status, json, html, location } = intercepted ?? respond(request);
    if (json != null) response.setHeader("content-type", "application/json");
    if (location != null) response.setHeader("location", location + url.pathname);
    if (html != null) response.setHeader("content-type", "text/html");
    response.writeHead(status).end(json == null ? html : JSON.stringify(json));
  }
});

/** Runs the server for the tests of a file. */
export function useServer(): void {
  beforeAll(async () => {
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const address = httpServer.address();
    if (address == null || typeof address === "string") throw new Error("The server has no port");
    server.url = `http://localhost:${address.port}`;
    server.otherUrl = `http://127.0.0.1:${address.port}`;
  });
  beforeEach(() => {
    server.requests = [];
    server.intercept = () => null;
    server.hold = Promise.resolve();
    server.meeting = { status: "transcribing", title: "Porada týmu", hasNotes: false };
  });
  afterAll(() => void httpServer.close());
}
