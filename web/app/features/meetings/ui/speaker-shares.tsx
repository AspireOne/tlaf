import { speakerTextColor, type Speaker } from "@/features/meetings/lib/speakers";
import { formatShare } from "@/shared/lib/format";

/** Who was in the call and how much they spoke. Says nothing about a single person. */
export function SpeakerShares({
  speakers,
  people,
}: {
  speakers: ReadonlyMap<string, Speaker>;
  people: readonly string[];
}) {
  const silent = people.filter((name) => !speakers.has(name));
  if (speakers.size + silent.length < 2) return null;
  return (
    <div className="flex flex-col gap-2.5 p-2">
      {speakers.size > 1 && (
        <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {[...speakers.values()].map(({ name, color, share }) => (
            <span key={name} style={{ backgroundColor: color, flexGrow: share }} />
          ))}
        </div>
      )}
      {/* In columns, so that whoever does not fit in the first row stands under somebody. */}
      <ul
        aria-label="Kdo byl v hovoru"
        className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-2 gap-y-1.5 text-sm"
      >
        {[...speakers.values()].map(({ name, color, share }) => (
          <Person key={name} name={name} color={color} share={share} />
        ))}
        {silent.map((name) => (
          <Person key={name} name={name} share={0} />
        ))}
      </ul>
    </div>
  );
}

/** Without a color, the dot is hollow: nothing else on the page belongs to that person. */
function Person({ name, color, share }: { name: string; color?: string; share: number }) {
  return (
    <li className="flex min-w-0 items-center gap-1.5">
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full border border-muted-foreground"
        style={color == null ? undefined : { backgroundColor: color, borderColor: color }}
      />
      <span
        className="truncate font-semibold"
        style={{ color: speakerTextColor(color) }}
        title={name}
      >
        {name}
      </span>
      <span className="text-muted-foreground tabular-nums">{formatShare(share)}</span>
    </li>
  );
}
