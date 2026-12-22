import { Button } from "@/shared/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { TargetDialog } from "@/shared/ui/target-dialog";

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
}: {
  target: T | null;
  onClose: () => void;
  title: (target: T) => string;
  description: string;
  confirmLabel: string;
  onConfirm: (target: T) => Promise<unknown>;
}) {
  return (
    <TargetDialog target={target} onClose={onClose} className="sm:max-w-md">
      {(shown) => (
        <>
          <DialogHeader>
            <DialogTitle>{title(shown)}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Zrušit
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                // While the dialog animates closed, it shows the last target; ignore clicks then.
                if (target == null) return;
                void onConfirm(target).then(onClose, () => undefined);
              }}
            >
              {confirmLabel}
            </Button>
          </DialogFooter>
        </>
      )}
    </TargetDialog>
  );
}
