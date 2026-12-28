import { Link } from "@tanstack/react-router";

import { Semicolon } from "@/shared/ui/semicolon";

import type { ReactNode } from "react";

/** The page around signing in. */
export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <div
        data-theme="dark"
        className="relative isolate flex flex-col justify-between overflow-hidden bg-ink px-6 py-5 text-foreground lg:w-[45%] lg:p-12"
      >
        <Semicolon className="absolute -right-28 -bottom-24 -z-10 h-[85%] rotate-12 text-primary max-lg:hidden 2xl:-right-16" />
        <p className="flex items-center gap-2.5 font-heading text-xl font-bold">
          <Semicolon className="h-7" />
          Tl;Af
        </p>
        <p
          lang="en"
          className="font-heading text-5xl leading-none font-bold tracking-tight whitespace-nowrap max-lg:hidden xl:text-6xl 2xl:text-7xl"
        >
          <span className="text-live">T</span>oo <span className="text-live">L</span>ong;
          <br />
          <span className="bg-linear-to-r from-foreground to-foreground/12 bg-clip-text text-transparent">
            <span className="text-live">A</span>lready <span className="text-live">F</span>orgot
          </span>
        </p>
      </div>
      <main className="relative flex flex-1 items-center justify-center px-4 py-12 max-lg:items-start">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="mt-2 text-pretty text-muted-foreground">
            Tl;Af nahraje hovor v Google Meet a připraví z něj přepis, zápis a seznam úkolů.
          </p>
          <div className="mt-6">{children}</div>
        </div>
        <Link
          to="/privacy"
          className="absolute right-6 bottom-5 text-sm text-muted-foreground underline-offset-4 hover:underline lg:right-12 lg:bottom-12"
        >
          Zásady ochrany soukromí
        </Link>
      </main>
    </div>
  );
}
