import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronDownIcon, LogOutIcon, SettingsIcon, ShieldIcon, UsersIcon } from "lucide-react";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { UserAvatar } from "@/shared/ui/user-avatar";

import { Brand } from "./brand";
import { ExtensionStatus } from "./extension-status";
import { ThemeSwitch } from "./theme-switch";

import type { components } from "@generated/api/schema";
import type { ReactNode } from "react";

type User = components["schemas"]["User"];

/** The bar at the top of every page. */
export function AppHeader({
  user,
  isSigningOut,
  onSignOut,
}: {
  user: User;
  isSigningOut: boolean;
  onSignOut: () => void;
}) {
  return (
    <header data-theme="dark" className="bg-ink text-foreground [view-transition-name:header]">
      <div className="mx-auto flex h-14 max-w-page items-center gap-2 px-4 sm:gap-8 sm:px-6 lg:px-10">
        <Brand className="max-sm:[&>span]:hidden" />
        <nav aria-label="Hlavní" className="flex gap-0.5 sm:gap-1">
          <PageLink to="/">Přehled</PageLink>
          <PageLink to="/meetings">Schůzky</PageLink>
          <PageLink to="/tasks">
            Úkoly
            <OpenTaskCount />
          </PageLink>
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <ExtensionStatus />
          <nav aria-label="Lidé a nastavení" className="flex gap-0.5 sm:gap-1">
            <IconLink to="/people" label="Lidé">
              <UsersIcon />
            </IconLink>
            <IconLink to="/settings" label="Nastavení">
              <SettingsIcon />
            </IconLink>
          </nav>
          <AccountMenu user={user} isSigningOut={isSigningOut} onSignOut={onSignOut} />
        </div>
      </div>
    </header>
  );
}

const LINK_CLASS =
  "flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors outline-none hover:bg-foreground/7 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-foreground/12 aria-[current=page]:text-foreground max-[24rem]:px-1.5 sm:px-3";

function PageLink({ to, children }: { to: "/" | "/meetings" | "/tasks"; children: ReactNode }) {
  return (
    <Link to={to} activeOptions={{ exact: to === "/" }} className={LINK_CLASS}>
      {children}
    </Link>
  );
}

/** A page around the work rather than part of it. Only an icon, which says its name when pointed at. */
function IconLink({
  to,
  label,
  children,
}: {
  to: "/people" | "/settings";
  label: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Link to={to} aria-label={label} className={cn(LINK_CLASS, "[&>svg]:size-4")} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function OpenTaskCount() {
  const { data } = $api.useQuery("get", "/api/action-items", {
    params: { query: { done: "false" } },
  });
  if (data == null || data.items.length === 0) return null;
  return (
    <span className="rounded-full bg-foreground/12 px-1.5 text-xs leading-5 tabular-nums max-sm:hidden">
      {data.items.length}
      {data.hasMore && "+"}
    </span>
  );
}

function AccountMenu({
  user,
  isSigningOut,
  onSignOut,
}: {
  user: User;
  isSigningOut: boolean;
  onSignOut: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="-mr-1.5 h-10 gap-2.5 px-1.5" />}
        aria-label={`Účet: ${user.name}`}
      >
        <UserAvatar user={user} tone="own" size="sm" className="size-7" />
        <span className="max-md:hidden">{user.name}</span>
        <ChevronDownIcon className="text-muted-foreground max-sm:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-1.5">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
        </div>
        <DropdownMenuSeparator />
        <div className="flex items-center justify-between px-2 py-1 text-sm">
          Vzhled
          <ThemeSwitch />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/privacy" />}>
          <ShieldIcon />
          Zásady ochrany soukromí
        </DropdownMenuItem>
        <DropdownMenuItem disabled={isSigningOut} onClick={onSignOut}>
          <LogOutIcon />
          Odhlásit se
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
