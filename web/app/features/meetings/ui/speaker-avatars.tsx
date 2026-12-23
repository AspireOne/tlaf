import { initials } from "@/shared/lib/initials";
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/shared/ui/avatar";

const MAX_SHOWN = 4;

/** Who spoke, at a glance. Names are read out and shown on hover. */
export function SpeakerAvatars({ speakers }: { speakers: readonly string[] }) {
  if (speakers.length === 0) return null;
  // One more than fits takes no more room than "+1".
  const shown = speakers.length > MAX_SHOWN + 1 ? speakers.slice(0, MAX_SHOWN) : speakers;
  const names = speakers.join(", ");
  return (
    <AvatarGroup className="space-x-1" role="img" aria-label={`Mluvili: ${names}`} title={names}>
      {shown.map((name) => (
        <Avatar key={name} size="sm" className="ring-card!">
          <AvatarFallback className="text-[0.625rem] font-medium">{initials(name)}</AvatarFallback>
        </Avatar>
      ))}
      {shown.length < speakers.length && (
        <AvatarGroupCount className="text-[0.625rem] ring-card!">
          +{speakers.length - shown.length}
        </AvatarGroupCount>
      )}
    </AvatarGroup>
  );
}
