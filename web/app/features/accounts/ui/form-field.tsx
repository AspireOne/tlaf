import { useId, type ComponentProps, type ReactNode } from "react";

import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

/** A form of one text input: its label, the input and the button. */
export function FormField({
  label,
  hint,
  action,
  ...input
}: {
  label: string;
  hint?: string;
  /** The button that sends the field, on the same row. */
  action: ReactNode;
} & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-3">
        <Input
          id={id}
          required
          aria-describedby={hint == null ? undefined : `${id}-hint`}
          {...input}
        />
        {action}
      </div>
      {hint != null && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
