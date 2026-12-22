import { Link } from "@tanstack/react-router";

import { markMatches } from "@/features/meetings/lib/search";
import { speakerName } from "@/features/meetings/lib/speakers";
import { formatDay, formatTimestamp } from "@/shared/lib/format";

import { UNTITLED } from "./title-field";

import type { components } from "@generated/api/schema";

type Quote = components["schemas"]["Quote"];

/** Where the searched words were said, by meeting. Each quote opens its moment. */
export function TranscriptQuotes({ quotes, search }: { quotes: readonly Quote[]; search: string }) {
  return (
    <section aria-labelledby="quotes-heading">
      <h2 id="quotes-heading" className="mb-4 text-xl font-semibold">
        Kde to zaznělo
      </h2>
      <div className="flex flex-col gap-6">
        {[...Map.groupBy(quotes, ({ meetingId }) => meetingId)].map(([meetingId, group]) => (
          <div key={meetingId}>
            <h3 className="mb-2 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{group[0]?.title ?? UNTITLED}</span>,{" "}
              {formatDay(group[0]?.startedAt ?? "")}
            </h3>
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {group.map((quote) => (
                <li key={`${quote.startMs}-${quote.text}`}>
                  <Link
                    to="/meetings/$meetingId"
                    params={{ meetingId }}
                    search={{ at: quote.startMs }}
                    className="grid grid-cols-[3.5rem_1fr] items-baseline gap-x-3 px-4 py-3 outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-5"
                  >
                    <span className="text-sm font-medium text-link tabular-nums">
                      {formatTimestamp(quote.startMs)}
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-3 text-pretty">
                        {markMatches(quote.text, search).map(({ text, isMatch }, index) =>
                          isMatch ? (
                            // oxlint-disable-next-line react/no-array-index-key -- Parts have no identity.
                            <mark key={index} className="rounded-xs bg-link-soft text-inherit">
                              {text}
                            </mark>
                          ) : (
                            text
                          ),
                        )}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {speakerName(quote.speaker)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
