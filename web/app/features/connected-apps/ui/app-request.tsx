import { CheckIcon } from "lucide-react";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardTitle } from "@/shared/ui/card";
import { LoadError } from "@/shared/ui/load-error";
import { Loading } from "@/shared/ui/loading";
import { Notice } from "@/shared/ui/notice";
import { Skeleton } from "@/shared/ui/skeleton";

/** Asks whether an app may read one's meetings. The app itself sent the person here. */
export function AppRequest({ requestId }: { requestId: string }) {
  const params = { path: { requestId } };
  const { data: app, error } = $api.useQuery(
    "get",
    "/api/connected-apps/requests/{requestId}",
    { params },
    // The server asks the app's website each time.
    { staleTime: Infinity },
  );
  const answer = $api.useMutation("post", "/api/connected-apps/requests/{requestId}", {
    onSuccess: ({ redirectUrl }) => globalThis.location.assign(redirectUrl),
  });

  // First, because an answered request does not exist anymore.
  if (answer.isSuccess) {
    return (
      <Notice icon={<CheckIcon />} title="Hotovo">
        Vraťte se do aplikace. Tuhle stránku můžete zavřít.
      </Notice>
    );
  }
  if (app == null) return error == null ? <AppRequestSkeleton /> : <LoadError error={error} />;
  const { name, host, returnsTo } = app;
  const decide = (isAllowed: boolean) => answer.mutate({ params, body: { isAllowed } });
  return (
    <Card className="text-base">
      <CardContent>
        <CardTitle>
          <h1 className="text-2xl">Připojit {name}?</h1>
        </CardTitle>
        <CardDescription className="mt-1 text-base">
          Aplikace z <strong className="text-foreground">{host}</strong> chce číst vaše schůzky.
        </CardDescription>
      </CardContent>
      <CardContent className="space-y-3">
        <ul className="list-disc space-y-1 pl-5">
          <li>Uvidí zápisy, přepisy a akční body ze schůzek, které vidíte vy.</li>
          <li>Co si přečte, dostane i ten, kdo provozuje její umělou inteligenci.</li>
          <li>Nic nezmění ani nesmaže. Zvuk nedostane.</li>
        </ul>
        <p className="text-muted-foreground">
          {returnsTo == null
            ? "Přístup dostane program na tomto počítači. Povolte ho, jen když jste ho právě sami připojovali."
            : `Přístup dostane ${returnsTo}. Povolte ho, jen když jste ho právě sami připojovali.`}
        </p>
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button variant="outline" disabled={answer.isPending} onClick={() => decide(false)}>
          Nepovolit
        </Button>
        <Button disabled={answer.isPending} onClick={() => decide(true)}>
          Povolit
        </Button>
      </CardFooter>
    </Card>
  );
}

/** Holds the place of the question. */
function AppRequestSkeleton() {
  return (
    <Loading>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-8 w-3/5" />
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="mt-2 h-24" />
          <Skeleton className="h-9 w-44 self-end" />
        </CardContent>
      </Card>
    </Loading>
  );
}
