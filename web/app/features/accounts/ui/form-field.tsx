import { useId, type ComponentProps } from "react";

import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

/** A labelled text input for forms that read their values with `FormData`. */
export function FormField({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        required
        className="h-10 bg-card"
        aria-describedby={hint == null ? undefined : `${id}-hint`}
        {...input}
      />
      {hint != null && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
