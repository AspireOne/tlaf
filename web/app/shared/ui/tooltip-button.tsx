import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

import type { ComponentProps } from "react";

/** A button with only an icon, which says what it does when pointed at. */
export function TooltipButton({
  label,
  tooltip = label,
  side,
  children,
  ...button
}: {
  label: string;
  /** Shorter than the label, where the place already says the rest. */
  tooltip?: string;
  side?: ComponentProps<typeof TooltipContent>["side"];
} & ComponentProps<typeof Button>) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="ghost" size="icon" aria-label={label} {...button} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side={side}>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
