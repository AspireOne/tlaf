import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

import type { ComponentProps } from "react";

/** A button with only an icon, which says what it does when pointed at. */
export function TooltipButton({
  label,
  tooltip = label,
  children,
  ...button
}: {
  label: string;
  /** Shorter than the label, where the place already says the rest. */
  tooltip?: string;
} & ComponentProps<typeof Button>) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="ghost" size="icon" aria-label={label} {...button} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
