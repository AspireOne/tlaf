import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Page } from "@/shared/ui/page";

import { ConnectButton } from "./connect-button";
import { InstallGuide, ToolbarHint } from "./install-guide";
import { useExtension } from "./use-extension";

/** Leads a new person to their first recording. Notices by itself when the extension is there. */
export function FirstSteps() {
  const extension = useExtension();
  const isUnknown = extension?.state === "unknown";
  const isInstalled = extension != null && !isUnknown && extension.state !== "missing";
  const isConnected = extension?.state === "connected";
  return (
    <Page className="max-w-3xl">
      <header>
        <h1 className="text-3xl font-bold text-balance sm:text-4xl">Nahrajte svůj první hovor</h1>
        <p className="mt-3 text-lg text-pretty text-muted-foreground">
          Tl;Af nahrává přímo z karty s hovorem, takže se do něj nepřipojuje žádný robot. O
          nahrávání proto řekněte ostatním sami. Zvuk zůstane na tomto serveru, ale přepis se jmény
          mluvčích se pošle službě DeepSeek, která z něj napíše zápis.{" "}
          <Link to="/privacy" className="font-medium text-link underline-offset-4 hover:underline">
            Co se s nahrávkou děje
          </Link>
        </p>
      </header>
      <ol className="flex flex-col gap-4">
        <Step
          number={1}
          title={isInstalled ? "Rozšíření je nainstalované" : "Nainstalujte rozšíření"}
          isDone={isInstalled}
        >
          {(isUnknown || extension?.state === "missing") && <InstallGuide />}
        </Step>
        <Step
          number={2}
          title={isConnected ? "Rozšíření je připojené" : "Připojte rozšíření k tomuto serveru"}
          isDone={isConnected}
        >
          {!isConnected && (
            <>
              <p>Aby vědělo, kam nahrávky ukládat. Prohlížeč se vás zeptá, jestli to povolíte.</p>
              {isUnknown && <ToolbarHint />}
              {isInstalled && (
                <div className="mt-3">
                  <ConnectButton />
                </div>
              )}
            </>
          )}
        </Step>
        <Step number={3} title="Připojte se k hovoru v Google Meet">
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
        <Step number={4} title="Po hovoru si přečtěte zápis">
          <p>
            Objeví se tady pár minut po jeho konci: shrnutí, úkoly a přepis, ve kterém každý okamžik
            jde přehrát.
          </p>
        </Step>
      </ol>
    </Page>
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
          <CardTitle className="flex items-center gap-3">
            <span
              aria-hidden
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold transition-colors",
                isDone ? "bg-primary text-primary-foreground" : "bg-link-soft text-link",
              )}
            >
              {isDone ? <CheckIcon className="size-4 animate-in zoom-in-50" /> : number}
            </span>
            <h2>{title}</h2>
          </CardTitle>
          {isDone && <CardDescription className="pl-10">Tento krok máte hotový.</CardDescription>}
        </CardHeader>
        {children !== false && (
          <CardContent className="pl-16 leading-relaxed">{children}</CardContent>
        )}
      </Card>
    </li>
  );
}
