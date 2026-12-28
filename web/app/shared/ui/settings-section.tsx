import { Card, CardContent, CardDescription, CardFooter, CardTitle } from "@/shared/ui/card";

import type { ReactNode } from "react";

/** One subject on a page of the settings. */
export function SettingsSection({
  title,
  description,
  action,
  footer,
  children,
}: {
  title: string;
  description: string;
  /** The control, when there is just one. It stands next to the title. */
  action?: ReactNode;
  /** A note and the button that saves, under a form of several fields. */
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card className="text-base">
      <CardContent className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1 basis-64">
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          <CardDescription className="mt-1 text-pretty">{description}</CardDescription>
        </div>
        {action}
      </CardContent>
      {children != null && <CardContent>{children}</CardContent>}
      {footer != null && (
        <CardFooter className="justify-between gap-4 py-3 text-sm text-muted-foreground">
          {footer}
        </CardFooter>
      )}
    </Card>
  );
}
