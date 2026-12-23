import { useQueryClient } from "@tanstack/react-query";
import { CloudOffIcon } from "lucide-react";

import { isRefusal } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";
import { Button } from "@/shared/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia } from "@/shared/ui/empty";

/** Stands in for a page that could not be loaded. */
export function LoadError({ error }: { error: unknown }) {
  const queryClient = useQueryClient();
  return (
    <Empty role="alert" className="py-24">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CloudOffIcon />
        </EmptyMedia>
        <EmptyDescription className="text-base">{errorMessage(error)}</EmptyDescription>
      </EmptyHeader>
      {/* Asking again changes nothing about a refusal. */}
      {!isRefusal(error) && (
        <EmptyContent>
          <Button
            variant="outline"
            onClick={() => void queryClient.refetchQueries({ type: "active" })}
          >
            Zkusit znovu
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
}
