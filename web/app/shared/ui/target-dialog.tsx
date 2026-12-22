import { useState, type ReactNode } from "react";

import { Dialog, DialogContent } from "@/shared/ui/dialog";

/**
 * A dialog about one target, open while there is one. The content mounts afresh on each open,
 * so form state starts over. While the dialog animates closed, it still shows the last target.
 */
export function TargetDialog<T>({
  target,
  onClose,
  className,
  children,
}: {
  target: T | null;
  onClose: () => void;
  className?: string;
  children: (target: T) => ReactNode;
}) {
  // Base UI unmounts the content only after the closing animation.
  const [last, setLast] = useState(target);
  if (target != null && target !== last) setLast(target);
  const shown = target ?? last;

  return (
    <Dialog open={target != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={className}>{shown == null ? null : children(shown)}</DialogContent>
    </Dialog>
  );
}
