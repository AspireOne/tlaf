import { z } from "zod";

import { AppError } from "#/shared/http/errors.ts";
import { logger } from "#/shared/logger.ts";

const log = logger.child({ module: "connected-apps" });

/** Plain http is fine only there: nobody else can listen in. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** An app that wants to be connected, as it describes itself. */
export type OAuthClient = {
  /** The address of its metadata document. Only whoever controls that address can use it. */
  clientId: string;
  clientName: string;
};

/** Reads the metadata document at this address. */
export type FetchClientMetadata = (url: URL) => Promise<string>;

const RedirectUri = z.url().refine((value) => {
  const url = new URL(value);
  return url.hash === "" && (url.protocol === "https:" || isLoopback(url));
}, "Redirect URIs must use https, or http on localhost, and have no fragment");

const MetadataDocument = z
  .object({
    client_id: z.string(),
    client_name: z.string().trim().min(1).max(200),
    redirect_uris: z.array(RedirectUri).min(1).max(10),
    token_endpoint_auth_method: z.string().optional(),
    token_endpoint_auth_methods_supported: z.array(z.string()).optional(),
  })
  // Apps prove themselves with PKCE and their redirect URI. One that insists on a key of its own
  // is refused rather than let in without it.
  .refine(
    (document) =>
      document.token_endpoint_auth_method === "none" ||
      document.token_endpoint_auth_methods_supported?.includes("none") === true,
    "The app must support token_endpoint_auth_method none",
  );

/**
 * Finds out which app is asking and that it may get the answer at `redirectUri`. The app's ID is
 * the address of its Client ID Metadata Document, so nothing has to be registered beforehand.
 * Call it only for people who are signed in: strangers must not make the server fetch addresses.
 */
export async function identifyClient(
  fetchClientMetadata: FetchClientMetadata,
  clientId: string,
  redirectUri: string,
): Promise<OAuthClient> {
  try {
    const url = new URL(clientId);
    if (url.protocol !== "https:" || url.pathname === "/" || url.hash !== "") {
      throw new Error("client_id is not the address of a metadata document");
    }
    const document = MetadataDocument.parse(JSON.parse(await fetchClientMetadata(url)));
    if (document.client_id !== clientId) throw new Error("The document is about another app");
    if (!document.redirect_uris.some((registered) => isSameRedirect(registered, redirectUri))) {
      throw new Error("The app does not list this redirect_uri");
    }
    return { clientId, clientName: document.client_name };
  } catch (error) {
    log.warn({ err: error, clientId, redirectUri }, "An app could not be identified");
    throw new AppError("unknown_app", "The app does not say properly who it is");
  }
}

/** The same address. Apps on one's own computer may use any free port (RFC 8252 §7.3). */
function isSameRedirect(registered: string, requested: string): boolean {
  if (registered === requested) return true;
  if (!URL.canParse(requested)) return false;
  const [a, b] = [new URL(registered), new URL(requested)];
  if (!isLoopback(a) || !isLoopback(b)) return false;
  // Whatever else is in the address, such as a user name, has to agree too.
  a.port = b.port;
  return a.href === b.href;
}

export const isLoopback = (url: URL) =>
  url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
