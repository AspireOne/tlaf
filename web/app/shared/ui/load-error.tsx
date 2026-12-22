import { errorMessage } from "@/shared/api/error-message";

/** Stands in for a page that could not be loaded. */
export function LoadError({ error }: { error: unknown }) {
  return (
    <p
      role="alert"
      className="mx-auto max-w-prose px-4 py-24 text-center text-lg text-muted-foreground"
    >
      {errorMessage(error)}
    </p>
  );
}
