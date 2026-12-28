import { cn } from "cn";

import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

import type { ReactNode } from "react";

type Option<Value extends string> = {
  value: Value;
  label: string;
  /** Stands in for the label, which is then read out and shown on hover. */
  icon?: ReactNode;
};

/** A choice of one from a few, all in sight. */
export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onValueChange,
  disabled = false,
  className,
}: {
  label: string;
  options: readonly Option<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  disabled?: boolean;
  /** `*:flex-1` stretches the options over a given width. */
  className?: string;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      variant="segmented"
      spacing={0.5}
      className={cn("bg-foreground/7 p-1", className)}
      disabled={disabled}
      value={[value]}
      // Pressing the current one again would leave none.
      onValueChange={([pressed]) => {
        const next = options.find((option) => option.value === pressed);
        if (next != null) onValueChange(next.value);
      }}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          {...(option.icon != null && { "aria-label": option.label, title: option.label })}
        >
          {option.icon ?? option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
