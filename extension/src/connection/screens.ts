import { settings } from "@tlaf/settings";

import { isFirefox } from "#/shared/browser.ts";
import { button, element, icon } from "#/shared/elements.ts";
import { isUnencrypted } from "#/shared/server-address.ts";
import { UPLOAD_PROBLEMS } from "#/shared/texts.ts";

import type { Backlog, ConnectReply, ServerStatus } from "#/shared/messages.ts";

type ConnectFailure = Extract<ConnectReply, { ok: false }>["reason"];

export type Screen =
  | {
      view: "address";
      text: string;
      isInvalid: boolean;
      /** The extension is connected, so there is something to go back to. */
      canCancel: boolean;
    }
  | {
      view: "confirm";
      server: string;
      /** The server the extension is connected to now. */
      replaces: string | null;
      failure: ConnectFailure | null;
      isBusy: boolean;
    }
  /** `status` is null until the server has answered. */
  | { view: "connected"; server: string; status: ServerStatus | null; isCopied: boolean };

export type Handlers = {
  onAddress: (text: string, canCancel: boolean) => void;
  onConnect: (server: string, replaces: string | null) => void;
  onChange: (text: string, canCancel: boolean) => void;
  onCancel: () => void;
  onCopy: (server: string) => void;
  onAllow: (server: string) => void;
  onRetry: () => void;
  onDisconnect: () => void;
  onDiscard: (server: string) => void;
};

/** Where the web app's page leads here. In Firefox it cannot. */
const START = isFirefox ? "na ikonu Tl;Af v liště prohlížeče" : "na „Připojit rozšíření“";

const FAILURES: Record<ConnectFailure, string> = {
  "no-access":
    "Prohlížeč přístup k serveru nepovolil. Zkuste to znovu a v okně, které se objeví, ho povolte.",
  offline:
    "Server neodpovídá. Zkontrolujte, že běží a že jeho adresa začíná správně: https://, nebo http://.",
  "not-tlaf": "Na této adrese běží něco jiného než Tl;Af. Zkontrolujte ji.",
  failed: "Rozšíření se nepodařilo připojit. Zkuste to znovu.",
};

const STATUSES: Record<ServerStatus, string> = {
  ready: "Všechno je připravené. V hovoru v Google Meet klikněte na Nahrávat.",
  "signed-out": "Ještě se na něm přihlaste, pak můžete nahrávat.",
  "no-access": "Prohlížeč k němu rozšíření nepouští, takže nahrávat nejde. Povolte mu přístup.",
  offline: "Server teď neodpovídá. Zkontrolujte, že běží a že jste připojení k síti.",
  "not-tlaf":
    "Na této adrese teď odpovídá něco jiného než Tl;Af. Zkontrolujte připojení k síti a server.",
};

export function drawScreen(area: HTMLElement, screen: Screen, handlers: Handlers): void {
  switch (screen.view) {
    case "address":
      return draw(area, addressForm(screen, handlers));
    case "confirm":
      return draw(area, confirmation(screen, handlers));
    case "connected":
      return draw(area, connection(screen, handlers));
  }
}

function addressForm(
  { text, isInvalid, canCancel }: Extract<Screen, { view: "address" }>,
  { onAddress, onCancel }: Handlers,
): Node[] {
  const input = document.createElement("input");
  Object.assign(input, { id: "address", value: text, placeholder: "https://tlaf.example.com" });
  Object.assign(input, { autocomplete: "url", autocapitalize: "none", spellcheck: false });
  input.inputMode = "url";
  const label = document.createElement("label");
  Object.assign(label, { htmlFor: input.id, textContent: "Adresa serveru" });
  const next = button("Pokračovat", () => {}, "primary");
  next.type = "submit";
  const form = document.createElement("form");
  form.append(label, input);
  if (isInvalid) {
    const error = alert(
      "Tohle není adresa serveru. Má vypadat třeba takto: https://tlaf.example.com.",
    );
    error.id = "address-error";
    input.ariaInvalid = "true";
    input.setAttribute("aria-describedby", error.id);
    form.append(error);
  }
  form.append(
    element(
      "div",
      "actions footer",
      next,
      ...(canCancel ? [button("Zrušit", onCancel, "quiet")] : []),
    ),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onAddress(input.value, canCancel);
  });
  return [
    element("h1", "", "Připojte rozšíření k serveru"),
    element(
      "p",
      "",
      `Nahrávky se ukládají na server, na kterém Tl;Af používáte. Nejsnazší je otevřít na něm Tl;Af a kliknout ${START}. Nebo sem napište jeho adresu.`,
    ),
    form,
  ];
}

function confirmation(
  { server, replaces, failure, isBusy }: Extract<Screen, { view: "confirm" }>,
  { onConnect, onChange, onCancel }: Handlers,
): Node[] {
  const isRisky = isUnencrypted(server);
  const verb = isRisky ? "Připojit bez šifrování" : "Připojit";
  const run = () => {
    if (!isBusy) onConnect(server, replaces);
  };
  const connect = button(isBusy ? "Připojuji…" : verb, run, "primary");
  // Not `disabled`, which would take the keyboard away from it.
  connect.ariaDisabled = String(isBusy);
  return [
    element("h1", "", "Připojit rozšíření k\u00a0tomuto serveru?"),
    address(server),
    element(
      "p",
      "",
      "Když v hovoru kliknete na Nahrávat, pošle na něj rozšíření zvuk celého hovoru, jeho název a kód, jména účastníků a kdy kdo mluvil. Na žádný jiný server je neposílá.",
    ),
    element(
      "p",
      "",
      "Server z toho udělá přepis a pošle ho se jmény jazykovému modelu (DeepSeek), který napíše zápis. Vidí ho ten, kdo server provozuje, připojte proto jen server, který znáte. ",
      privacyLink(),
    ),
    element("p", "", "Prohlížeč se pak zeptá, jestli rozšíření pustit na jeho adresu."),
    ...(replaces == null
      ? []
      : [
          element(
            "p",
            "",
            "Nahradí server ",
            element("strong", "", replaces),
            ". Co jste na něj nahráli, tam zůstane.",
          ),
        ]),
    ...(isRisky
      ? [
          element(
            "p",
            "note",
            "Spojení s tímto serverem není šifrované, takže nahrávky může odposlechnout kdokoli ve stejné síti. Pokračujte jen v síti, které věříte. Bezpečná adresa začíná https://.",
          ),
        ]
      : []),
    ...(failure == null ? [] : [alert(FAILURES[failure])]),
    element(
      "div",
      "actions footer",
      connect,
      ...(isBusy
        ? []
        : [button("Zadat jinou adresu", () => onChange(server, replaces != null), "outline")]),
      ...(isBusy || replaces == null ? [] : [button("Zrušit", onCancel, "quiet")]),
    ),
  ];
}

function connection(
  { server, status, isCopied }: Extract<Screen, { view: "connected" }>,
  { onAllow, onRetry, onChange, onDisconnect, onCopy }: Handlers,
): Node[] {
  const open = (label: string) => link(label, server, "primary");
  const retry = button("Zkusit znovu", onRetry, "primary");
  const solution = {
    ready: open("Otevřít Tl;Af"),
    "signed-out": open("Přihlásit se"),
    "no-access": button("Povolit přístup", () => onAllow(server), "primary"),
    offline: retry,
    "not-tlaf": retry,
  };
  const news = element(
    "p",
    "status",
    status == null ? "Zjišťuji, jestli odpovídá…" : STATUSES[status],
  );
  news.role = "status";
  const copy = button("", () => onCopy(server), "icon");
  copy.title = isCopied ? "Zkopírováno" : "Zkopírovat adresu";
  copy.ariaLabel = copy.title;
  copy.append(icon(isCopied ? "check" : "copy"));
  news.dataset["tone"] = status == null ? "busy" : status === "ready" ? "good" : "trouble";
  return [
    element("h1", "", "Rozšíření je připojené k serveru"),
    element("div", "address", element("span", "", server), copy),
    news,
    ...(isUnencrypted(server)
      ? [element("p", "note", "Spojení není šifrované. Nahrávejte jen v síti, které věříte.")]
      : []),
    element(
      "div",
      "actions footer",
      ...(status == null ? [] : [solution[status]]),
      button("Změnit server", () => onChange("", true), "outline"),
      button("Odpojit", onDisconnect, "quiet"),
    ),
  ];
}

/** Recordings that still wait for servers the extension was connected to before. */
export function drawBacklogs(area: HTMLElement, backlogs: Backlog[], handlers: Handlers): void {
  if (backlogs.length === 0) return draw(area, []);
  draw(area, [
    element("h2", "", "Nahrávky pro jiný server"),
    element("p", "", "Patří na server, na kterém začaly. Odešlou se tam samy."),
    element("ul", "", ...backlogs.map((backlog) => backlogItem(backlog, handlers))),
  ]);
}

function backlogItem(
  { server, problem, isRecording }: Backlog,
  { onAllow, onDiscard }: Handlers,
): Node {
  const news =
    problem != null ? UPLOAD_PROBLEMS[problem] : isRecording ? "Právě se nahrává." : "Odesílá se…";
  const discard = button("Zahodit", () => askToDiscard(server, onDiscard), "outline");
  const actions = [
    ...(problem === "no-access"
      ? [button("Povolit přístup", () => onAllow(server), "outline")]
      : []),
    ...(problem === "signed-out" || problem === "other-account"
      ? [link("Přihlásit se", server, "outline")]
      : []),
    ...(problem != null && !isRecording ? [discard] : []),
  ];
  return element(
    "li",
    "",
    address(server),
    element("p", "", news),
    ...(actions.length === 0 ? [] : [element("div", "actions", ...actions)]),
  );
}

/** For a server that will not come back. */
function askToDiscard(server: string, onDiscard: (server: string) => void): void {
  const dialog = document.createElement("dialog");
  const title = element("h2", "", "Zahodit nahrávku?");
  title.id = "discard-title";
  dialog.setAttribute("aria-labelledby", title.id);
  const discard = () => {
    dialog.close();
    onDiscard(server);
  };
  dialog.append(
    title,
    element("p", "", "Smaže se to, co tenhle server ještě nedostal. Nejde to vrátit."),
    address(server),
    element(
      "div",
      "actions",
      button("Nechat čekat", () => dialog.close(), "outline"),
      button("Zahodit", discard, "destructive"),
    ),
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

const address = (server: string) => element("p", "address", server);

/** The extension's own policy, which holds for every server. */
function privacyLink(): HTMLAnchorElement {
  const node = document.createElement("a");
  // In a new tab, or people would lose their way back here.
  return Object.assign(node, {
    href: `${settings.extension.site}/privacy.html`,
    target: "_blank",
    textContent: "Zásady ochrany soukromí",
  });
}

function alert(text: string): HTMLElement {
  const node = element("p", "error", text);
  node.role = "alert";
  return node;
}

function link(label: string, href: string, className: string): HTMLAnchorElement {
  const node = document.createElement("a");
  return Object.assign(node, { href, className: `button ${className}`, textContent: label });
}

/** Replaces what the area shows, if that changes anything. The keyboard stays where it was. */
function draw(area: HTMLElement, nodes: Node[]): void {
  const next = document.createElement("section");
  next.append(...nodes);
  if (next.isEqualNode(area)) return;
  const focused = document.activeElement;
  const hadFocus = area.contains(focused);
  const wording = focused?.textContent;
  area.replaceChildren(...nodes);
  if (!hadFocus) return;
  const buttons = [...area.querySelectorAll<HTMLElement>("input, button, .button")];
  (buttons.find((b) => b.textContent === wording) ?? buttons[0])?.focus();
}
