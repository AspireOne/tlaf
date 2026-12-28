import { keepPreviousData } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { CHECK_ACCESS_MS, refetchMeetingsEvery } from "@/features/meetings/lib/polling";
import { matches } from "@/features/meetings/lib/search";
import { $api } from "@/shared/api/client";
import { Input } from "@/shared/ui/input";
import { LoadError } from "@/shared/ui/load-error";
import { Page, PageHeader } from "@/shared/ui/page";

import { MeetingDays } from "./meeting-days";
import { MeetingsSkeleton } from "./meetings-skeleton";
import { TranscriptQuotes } from "./transcript-quotes";

/** One letter is in every sentence. */
const MIN_QUOTE_SEARCH = 2;
/** The most the server accepts. */
const MAX_SEARCH = 200;

/** Every meeting by day, newest first. `firstSteps` shows before the first one. */
export function MeetingList({ firstSteps }: { firstSteps: ReactNode }) {
  const [search, setSearch] = useState("");
  const { data: meetings, error } = $api.useQuery("get", "/api/meetings", undefined, {
    refetchInterval: ({ state: { data } }) => refetchMeetingsEvery(data),
  });
  const words = search.trim();
  const isSearchingQuotes = words.length >= MIN_QUOTE_SEARCH;
  const quoteSearch = $api.useQuery(
    "get",
    "/api/transcripts/search",
    { params: { query: { words } } },
    {
      enabled: isSearchingQuotes,
      placeholderData: keepPreviousData,
      refetchInterval: ({ state: { data } }) =>
        data?.some(({ sharedBy }) => sharedBy != null) === true && CHECK_ACCESS_MS,
    },
  );
  const quotes = (isSearchingQuotes ? quoteSearch.data : null) ?? [];

  if (meetings == null) return error == null ? <MeetingsSkeleton /> : <LoadError error={error} />;
  if (meetings.length === 0) return firstSteps;
  const found = meetings.filter(({ title, people }) =>
    matches([meetingName(title), ...people].join(" "), search),
  );
  return (
    <Page>
      <PageHeader title="Schůzky">
        <div className="relative w-full sm:w-80">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Hledat ve schůzkách"
            placeholder="Název, účastník, co zaznělo"
            className="pl-9"
            maxLength={MAX_SEARCH}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </PageHeader>
      {found.length === 0 &&
        quotes.length === 0 &&
        !quoteSearch.isFetching &&
        quoteSearch.error == null && <p className="text-muted-foreground">Nic takového tu není.</p>}
      <div className="flex flex-col gap-8">
        <MeetingDays meetings={found} />
        {isSearchingQuotes && quoteSearch.error != null && <LoadError error={quoteSearch.error} />}
        {quotes.length > 0 && <TranscriptQuotes quotes={quotes} search={words} />}
      </div>
    </Page>
  );
}
