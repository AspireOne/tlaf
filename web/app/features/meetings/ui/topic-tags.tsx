import { Badge } from "@/shared/ui/badge";

const MAX_SHOWN = 4;

/** What a meeting was about, at a glance. */
export function TopicTags({ topics }: { topics: readonly string[] }) {
  if (topics.length === 0) return null;
  // One more than fits takes no more room than "+1".
  const shown = topics.length > MAX_SHOWN + 1 ? topics.slice(0, MAX_SHOWN) : topics;
  return (
    <span className="flex flex-wrap gap-1.5">
      {shown.map((topic) => (
        <Badge key={topic} variant="secondary" className="max-w-full">
          <span className="truncate">{topic}</span>
        </Badge>
      ))}
      {shown.length < topics.length && (
        <Badge variant="secondary">+{topics.length - shown.length}</Badge>
      )}
    </span>
  );
}
