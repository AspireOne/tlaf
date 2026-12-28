import { useState, type ReactNode } from "react";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";

/**
 * Asks before something that cannot be undone happens to `target`. Open while there is a target.
 * Closes itself once `onConfirm` resolves; on failure it stays open (the query client shows the
 * error).
 */
export function ConfirmDialog<T>({
  target,
  onClose,
  title,
  description,
  confirmLabel,
  onConfirm,
  children,
}: {
  target: T | null;
  onClose: () => void;
  title: string | ((target: T) => string);
  description: string | ((target: T) => string);
  confirmLabel: string;
  onConfirm: (target: T) => Promise<unknown>;
  /** What there is to choose before confirming. */
  children?: ReactNode;
}) {
  // The dialog still shows the last target while it animates closed.
  const [last, setLast] = useState(target);
  if (target != null && target !== last) setLast(target);
  const shown = target ?? last;
  return (
    <Dialog open={target != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {shown != null && (
          <>
            <DialogHeader>
              <DialogTitle>{textFor(title, shown)}</DialogTitle>
              <DialogDescription>{textFor(description, shown)}</DialogDescription>
            </DialogHeader>
            {children}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Zrušit
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  // Clicks while it animates closed do nothing.
                  if (target == null) return;
                  void onConfirm(target).then(onClose, () => undefined);
                }}
              >
                {confirmLabel}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const textFor = <T,>(text: string | ((target: T) => string), target: T) =>
  typeof text === "string" ? text : text(target);
