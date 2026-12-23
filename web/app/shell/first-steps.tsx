import { cn } from "cn";
import { CheckIcon } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";

import { InstallGuide } from "./install-guide";
import { useExtensionVersion } from "./use-extension-version";

/** Leads a new person to their first recording. Notices by itself when the extension is there. */
export function FirstSteps() {
  const isInstalled = useExtensionVersion() != null;
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-semibold text-balance">Nahrajte svůj první hovor</h1>
      <p className="mt-3 mb-8 text-lg text-pretty text-muted-foreground">
        Tl;Af nahrává přímo z karty s hovorem, takže se do něj nepřipojuje žádný robot. O nahrávání
        proto řekněte ostatním sami.
      </p>
      <ol className="flex flex-col gap-4">
        <Step
          number={1}
          title={isInstalled ? "Rozšíření je nainstalované" : "Nainstalujte rozšíření"}
          isDone={isInstalled}
        >
          {!isInstalled && <InstallGuide />}
        </Step>
        <Step number={2} title="Připojte se k hovoru v Google Meet">
          <p>
            Vlevo dole se objeví tlačítko Nahrávat. Pokud ne, obnovte stránku hovoru.{" "}
            <a
              href="https://meet.google.com"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-link underline-offset-4 hover:underline"
            >
              Otevřít Google Meet
            </a>
          </p>
        </Step>
        <Step number={3} title="Po hovoru si přečtěte zápis">
          <p>
            Objeví se tady pár minut po jeho konci: shrnutí, úkoly a přepis, ve kterém každý okamžik
            jde přehrát.
          </p>
        </Step>
      </ol>
    </div>
  );
}

function Step({
  number,
  title,
  isDone = false,
  children,
}: {
  number: number;
  title: string;
  isDone?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3 font-semibold">
            <span
              aria-hidden
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold transition-colors",
                isDone ? "bg-primary text-primary-foreground" : "bg-muted",
              )}
            >
              {isDone ? <CheckIcon className="size-4 animate-in zoom-in-50" /> : number}
            </span>
            <h2>{title}</h2>
          </CardTitle>
          {isDone && <CardDescription className="pl-10">Tento krok máte hotový.</CardDescription>}
        </CardHeader>
        {children !== false && (
          <CardContent className="pl-14 leading-relaxed">{children}</CardContent>
        )}
      </Card>
    </li>
  );
}
