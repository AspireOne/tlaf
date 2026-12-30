import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import { NotebookPenIcon, PuzzleIcon, ServerIcon, SparklesIcon, UserIcon } from "lucide-react";

import { buttonVariants } from "@/shared/ui/button";

import type { ReactNode } from "react";

/** The pages of the settings: one's own, and those that apply to everybody on the server. */
export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
  return (
    <nav
      aria-label="Nastavení"
      className="flex gap-1 max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 max-lg:py-1 lg:flex-col lg:gap-6"
    >
      <Group label="Moje">
        <PageLink to="/settings/account" icon={<UserIcon />}>
          Účet
        </PageLink>
        <PageLink to="/settings/notes" icon={<NotebookPenIcon />}>
          Zápisy
        </PageLink>
        <PageLink to="/settings/extension" icon={<PuzzleIcon />}>
          Rozšíření
        </PageLink>
        <PageLink to="/settings/apps" icon={<SparklesIcon />}>
          AI a MCP
        </PageLink>
      </Group>
      {isAdmin && (
        <Group label="Pro všechny">
          <PageLink to="/settings/server" icon={<ServerIcon />}>
            Server
          </PageLink>
        </Group>
      )}
    </nav>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-1 lg:flex-col">
      <p className="px-3 pb-1 text-sm text-muted-foreground max-lg:hidden">{label}</p>
      {children}
    </div>
  );
}

function PageLink({
  to,
  icon,
  children,
}: {
  to: LinkProps["to"];
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className={cn(
        buttonVariants({ variant: "ghost" }),
        "justify-start text-muted-foreground aria-[current=page]:bg-foreground/8 aria-[current=page]:text-foreground max-lg:px-2.5 aria-[current=page]:[&>svg]:text-link max-lg:[&>svg]:hidden",
      )}
    >
      {icon}
      {children}
    </Link>
  );
}
