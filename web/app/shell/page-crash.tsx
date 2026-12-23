import { TriangleAlertIcon } from "lucide-react";

import { Button } from "@/shared/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/empty";

/** Stands in for a page that could not be drawn because of a bug. React has put the bug in the console. */
export function PageCrash() {
  return (
    <Empty className="py-24">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TriangleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>Stránku se nepodařilo zobrazit</EmptyTitle>
        <EmptyDescription>
          O nahrávky ani zápisy jste nepřišli. Zkuste stránku načíst znovu.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={() => window.location.reload()}>Načíst znovu</Button>
      </EmptyContent>
    </Empty>
  );
}
