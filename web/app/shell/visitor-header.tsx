import { Brand } from "./brand";
import { ThemeSwitch } from "./theme-switch";

/** Stands above a shared meeting, in place of the usual bar: visitors have nowhere else to go. */
export function VisitorHeader() {
  return (
    <header data-theme="dark" className="bg-ink text-foreground">
      <div className="mx-auto flex h-14 max-w-page items-center justify-between px-4 sm:px-6 lg:px-10">
        <Brand />
        <ThemeSwitch />
      </div>
    </header>
  );
}
