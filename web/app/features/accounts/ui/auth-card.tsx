import { Semicolon } from "@/shared/ui/semicolon";

import type { ReactNode } from "react";

/** The page around signing in and creating an account. */
export function AuthCard({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <div
        data-theme="dark"
        className="relative isolate flex flex-col justify-between overflow-hidden bg-ink px-6 py-5 text-foreground lg:w-[45%] lg:p-12"
      >
        <Semicolon className="absolute -right-16 -bottom-24 -z-10 h-[85%] rotate-12 text-primary max-lg:hidden" />
        <p className="flex items-center gap-2.5 font-heading text-xl font-bold">
          <Semicolon className="h-7" />
          Tl;Af
        </p>
        <p className="max-w-md font-heading text-5xl leading-[1.05] font-bold text-balance max-lg:hidden">
          Vy mluvte. Zápis se napíše sám.
        </p>
      </div>
      <main className="flex flex-1 items-center justify-center px-4 py-12 max-lg:items-start">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-bold">{title}</h1>
          {intro != null && <p className="mt-2 text-muted-foreground">{intro}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
