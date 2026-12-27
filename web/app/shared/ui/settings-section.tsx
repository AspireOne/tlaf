import { Card, CardContent } from "@/shared/ui/card";

import type { ReactNode } from "react";

/** One subject of the settings: what it is about on the left, the settings on the right. */
export function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  /** For links that lead here. */
  id?: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="grid scroll-mt-6 gap-x-10 gap-y-4 border-t pt-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:pt-8"
    >
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-1.5 max-w-prose text-sm text-pretty text-muted-foreground">
          {description}
        </p>
      </div>
      <Card className="self-start text-base">
        <CardContent>{children}</CardContent>
      </Card>
    </section>
  );
}
