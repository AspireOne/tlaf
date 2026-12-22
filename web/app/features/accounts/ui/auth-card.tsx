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
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <img src="/logo.svg" alt="Tl;Af" className="mb-6 size-12" />
        <h1 className="text-2xl font-semibold">{title}</h1>
        {intro != null && <p className="mt-2 text-muted-foreground">{intro}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
