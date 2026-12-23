import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

import { useTheme, type Theme } from "@/shared/hooks/use-theme";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

const THEMES: { value: Theme; label: string; Icon: typeof SunIcon }[] = [
  { value: "light", label: "Světlý", Icon: SunIcon },
  { value: "dark", label: "Tmavý", Icon: MoonIcon },
  { value: "system", label: "Podle systému", Icon: MonitorIcon },
];

export function ThemeSwitch({ withLabels = false }: { withLabels?: boolean }) {
  const { theme, setTheme } = useTheme();
  return (
    <ToggleGroup
      aria-label="Vzhled"
      variant="outline"
      spacing={0}
      value={[theme]}
      // Pressing the current one again would leave none.
      onValueChange={([pressed]) => {
        const next = THEMES.find(({ value }) => value === pressed);
        if (next != null) setTheme(next.value);
      }}
    >
      {THEMES.map(({ value, label, Icon }) => (
        <ToggleGroupItem key={value} value={value} aria-label={label} title={label}>
          <Icon />
          {withLabels && label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
