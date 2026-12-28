import { cn } from "cn";

import { initials } from "@/shared/lib/initials";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/avatar";

import type { ComponentProps } from "react";

const TONES = {
  /** The person who is signed in. */
  own: "bg-primary text-primary-foreground",
  default: "bg-link-soft text-link",
  /** Somebody deactivated. */
  muted: "",
};

/** Somebody's picture from Google, or their initials. */
export function UserAvatar({
  user: { name, pictureUrl },
  tone = "default",
  className,
  ...props
}: {
  user: { name: string; pictureUrl: string | null };
  tone?: keyof typeof TONES;
} & ComponentProps<typeof Avatar>) {
  return (
    <Avatar className={cn(tone === "muted" && "opacity-60 grayscale", className)} {...props}>
      {pictureUrl != null && (
        // Google does not need to know which page shows it, and refuses some that say so.
        <AvatarImage src={pictureUrl} alt="" referrerPolicy="no-referrer" />
      )}
      <AvatarFallback className={cn("font-medium", TONES[tone])}>{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
