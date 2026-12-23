import { keepPreviousData } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { isProcessing, POLL_MS } from "@/features/meetings/lib/polling";
import { matches } from "@/features/meetings/lib/search";
import { $api } from "@/shared/api/client";
import { formatDay, formatDuration, formatTime } from "@/shared/lib/format";
import { Input } from "@/shared/ui/input";
import { LoadError } from "@/shared/ui/load-error";
import { PageSpinner } from "@/shared/ui/page-spinner";

import { UNTITLED } from "./title-field";
import { TranscriptQuotes } from "./transcript-quotes";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingListItem"];

const STATUS: Record<Meeting["status"], string | null> = {
  recording: "Nahrává se",
  transcribing: "Přepisuje se",
  summarizing: "Píše se zápis",
  failed: "Nezpracováno",
  ready: null,
};

/** One letter is in every sentence. */
const MIN_QUOTE_SEARCH = 2;
/** The most the server accepts. */
const MAX_SEARCH = 200;

/** Every meeting by day, newest first. `emptyState` shows before the first one. */
export function MeetingList({ emptyState }: { emptyState: ReactNode }) {
  const [search, setSearch] = useState("");
  const { data: meetings, error } = $api.useQuery("get", "/api/meetings", undefined, {
    refetchInterval: ({ state: { data } }) =>
      data?.some((meeting) => isProcessing(meeting)) === true && POLL_MS,
  });
  const words = search.trim();
  const isSearchingQuotes = words.length >= MIN_QUOTE_SEARCH;
  const quoteSearch = $api.useQuery(
    "get",
    "/api/transcripts/search",
    { params: { query: { words } } },
    { enabled: isSearchingQuotes, placeholderData: keepPreviousData },
  );
  const quotes = (isSearchingQuotes ? quoteSearch.data : null) ?? [];

  if (meetings == null) return error == null ? <PageSpinner /> : <LoadError error={error} />;
  if (meetings.length === 0) return emptyState;
  const found = meetings.filter(({ title, speakers }) =>
    matches([title ?? UNTITLED, ...speakers].join(" "), search),
  );
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">Schůzky</h1>
        <div className="relative w-full sm:w-72">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Hledat ve schůzkách"
            placeholder="Název, účastník, co zaznělo"
            className="h-9 bg-card pl-9"
            maxLength={MAX_SEARCH}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>
      {found.length === 0 &&
        quotes.length === 0 &&
        !quoteSearch.isFetching &&
        quoteSearch.error == null && <p className="text-muted-foreground">Nic takového tu není.</p>}
      <div className="flex flex-col gap-8">
        {[...Map.groupBy(found, ({ startedAt }) => formatDay(startedAt))].map(([day, group]) => (
          <section key={day}>
            <h2 className="mb-2 text-sm font-medium text-muted-foreground first-letter:uppercase">
              {day}
            </h2>
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {group.map((meeting) => (
                <MeetingRow key={meeting.id} meeting={meeting} />
              ))}
            </ul>
          </section>
        ))}
        {isSearchingQuotes && quoteSearch.error != null && <LoadError error={quoteSearch.error} />}
        {quotes.length > 0 && <TranscriptQuotes quotes={quotes} search={words} />}
      </div>
    </div>
  );
}

function MeetingRow({ meeting }: { meeting: Meeting }) {
  const { id, title, startedAt, durationMs, status, speakers } = meeting;
  const statusLabel = STATUS[status];
  return (
    <li>
      <Link
        to="/meetings/$meetingId"
        params={{ meetingId: id }}
        className="grid grid-cols-[3.5rem_1fr_auto] items-baseline gap-x-3 px-4 py-3.5 outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-5"
      >
        <span className="text-sm text-muted-foreground tabular-nums">{formatTime(startedAt)}</span>
        <span className="min-w-0">
          <span className="line-clamp-2 font-medium sm:line-clamp-1">{title ?? UNTITLED}</span>
          {speakers.length > 0 && (
            <span className="block truncate text-sm text-muted-foreground">
              {speakers.join(", ")}
            </span>
          )}
        </span>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          {status === "recording" && (
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-live" />
          )}
          {statusLabel ?? formatDuration(durationMs)}
        </span>
      </Link>
    </li>
  );
}
