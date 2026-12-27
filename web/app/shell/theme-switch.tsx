import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

import { useTheme, type Theme } from "@/shared/hooks/use-theme";
import { SegmentedControl } from "@/shared/ui/segmented-control";

const THEMES: { value: Theme; label: string; icon: React.ReactNode }[] = [
  { value: "light", label: "Světlý", icon: <SunIcon /> },
  { value: "dark", label: "Tmavý", icon: <MoonIcon /> },
  { value: "system", label: "Podle systému", icon: <MonitorIcon /> },
];
const LABELLED_THEMES = THEMES.map(({ value, label }) => ({ value, label }));

export function ThemeSwitch({ withLabels = false }: { withLabels?: boolean }) {
  const { theme, setTheme } = useTheme();
  return (
    <SegmentedControl
      label="Vzhled"
      options={withLabels ? LABELLED_THEMES : THEMES}
      value={theme}
      onValueChange={setTheme}
    />
  );
}
