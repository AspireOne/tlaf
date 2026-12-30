import { useId } from "react";

import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";

import type { ReactNode } from "react";

type Choice<Value extends string> = { value: Value; label: string; description: ReactNode };

/** A choice of one from a few that need explaining. */
export function ChoiceList<Value extends string>({
  labelledBy,
  label,
  choices,
  value,
  isSaving,
  onValueChange,
}: {
  choices: readonly Choice<Value>[];
  value: Value;
  /** Takes one change at a time: two at once could arrive the other way round. */
  isSaving: boolean;
  onValueChange: (value: Value) => void;
} & ({ label: string; labelledBy?: never } | { labelledBy: string; label?: never })) {
  const id = useId();
  return (
    <RadioGroup
      aria-label={label}
      aria-labelledby={labelledBy}
      value={value}
      readOnly={isSaving}
      aria-busy={isSaving}
      onValueChange={(next: Value) => onValueChange(next)}
      className="gap-1 transition-opacity aria-busy:opacity-60"
    >
      {choices.map((choice) => (
        <label
          key={choice.value}
          htmlFor={`${id}-${choice.value}`}
          className="flex cursor-pointer gap-3 rounded-lg p-2.5 hover:bg-muted has-data-checked:bg-muted"
        >
          <RadioGroupItem id={`${id}-${choice.value}`} value={choice.value} className="mt-0.5" />
          <span>
            <span className="block text-sm font-medium">{choice.label}</span>
            <span className="block text-sm text-muted-foreground">{choice.description}</span>
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}
