import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, LogOutIcon, SettingsIcon } from "lucide-react";

import { initials } from "@/shared/lib/initials";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

import { ThemeSwitch } from "./theme-switch";

const PAGES = [
  { to: "/", label: "Přehled" },
  { to: "/meetings", label: "Schůzky" },
  { to: "/tasks", label: "Úkoly" },
] as const;

/** `user` is null for visitors of a shared link. */
export function AppHeader({
  user,
  onSignOut,
}: {
  user: { name: string; email: string } | null;
  onSignOut?: () => void;
}) {
  return (
    <header className="border-b bg-card [view-transition-name:header]">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Link
          to="/"
          aria-label="Tl;Af"
          className="flex items-center gap-2.5 rounded-md text-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <img src="/logo.svg" alt="" className="size-7" />
          <span className={user == null ? undefined : "max-sm:hidden"}>Tl;Af</span>
        </Link>
        {user != null && (
          <nav aria-label="Hlavní" className="flex h-full gap-1">
            {PAGES.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: to === "/" }}
                className="relative flex items-center rounded-md px-2.5 text-sm font-medium text-muted-foreground transition-colors outline-none after:absolute after:inset-x-2.5 after:-bottom-px after:h-0.5 after:scale-x-0 after:rounded-full after:bg-foreground after:transition-transform hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-[current=page]:text-foreground aria-[current=page]:after:scale-x-100"
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
        <div className="ml-auto">
          {user == null ? (
            <ThemeSwitch />
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" className="h-10 gap-2 px-1.5" />}
                aria-label={`Účet: ${user.name}`}
              >
                <Avatar size="sm" className="size-7">
                  <AvatarFallback>{initials(user.name)}</AvatarFallback>
                </Avatar>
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
                <DropdownMenuItem render={<Link to="/settings" />}>
                  <SettingsIcon />
                  Nastavení
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onSignOut}>
                  <LogOutIcon />
                  Odhlásit se
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </header>
  );
}
