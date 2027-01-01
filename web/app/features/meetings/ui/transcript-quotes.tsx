import { Link } from "@tanstack/react-router";
import { cn } from "cn";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { markMatches } from "@/features/meetings/lib/search";
import { speakerName } from "@/features/meetings/lib/speakers";
import { timestampVariants } from "@/features/meetings/lib/timestamp-variants";
import { formatDay, formatTimestamp } from "@/shared/lib/format";
import { Card } from "@/shared/ui/card";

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
              <span className="font-medium text-foreground">{meetingName(group[0]?.title)}</span>,{" "}
              {formatDay(group[0]?.startedAt ?? "")}
              {group[0]?.sharedBy != null && `, sdílí ${group[0].sharedBy}`}
            </h3>
            <ul className="flex flex-col gap-3">
              {group.map((quote) => (
                <li key={`${quote.startMs}-${quote.text}`}>
                  <Card interactive className="gap-0 py-0 text-base">
                    <Link
                      to="/meetings/$meetingId"
                      params={{ meetingId }}
                      search={{ at: quote.startMs }}
                      className="group/quote grid grid-cols-[4rem_1fr] items-baseline gap-x-3 px-4 py-3 outline-none focus-visible:bg-link-soft sm:px-6"
                    >
                      <span
                        className={cn(
                          timestampVariants(),
                          "justify-self-start group-hover/quote:bg-primary group-hover/quote:text-primary-foreground",
                        )}
                      >
                        {formatTimestamp(quote.startMs)}
                      </span>
                      <span className="min-w-0">
                        <span className="line-clamp-3 text-pretty text-prose">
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
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
