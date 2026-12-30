/** An error the OAuth protocol defines, for the app's developer (RFC 6749 §5.2). */
export class OAuthError extends Error {
  override name = "OAuthError";
  readonly error: string;
  readonly status = 400;

  constructor(error: string, description: string) {
    super(description);
    this.error = error;
  }
}
