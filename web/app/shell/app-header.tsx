import { Link } from "@tanstack/react-router";
import { LogOutIcon, SettingsIcon } from "lucide-react";

import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

/** `user` is null for visitors of a shared link. */
export function AppHeader({
  user,
  onSignOut,
}: {
  user: { name: string; email: string } | null;
  onSignOut?: () => void;
}) {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-md text-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <img src="/logo.svg" alt="" className="size-7" />
          Tl;Af
        </Link>
        {user != null && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" />}>
              {user.name}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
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
    </header>
  );
}
