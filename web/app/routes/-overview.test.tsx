import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settings } from "@tlaf/settings";
import { delay, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { installExtension } from "@/test/extension";
import { apiDefaults, LISTED, MEETING, USER, SHARE } from "@/test/fixtures";
import { renderApp } from "@/test/test-utils";

const EXTENSION = "data-tlaf-extension";

beforeEach(() => apiMockServer.use(...apiDefaults()));
afterEach(() => document.documentElement.removeAttribute(EXTENSION));

test("the overview separates what is going on from finished meetings", async () => {
  const recording = { ...LISTED, id: "m2", title: "Volání s Janou", overview: null };
  apiMockServer.use(
    http.get("/api/meetings", ({ response }) =>
      response(200).json([{ ...recording, status: "recording" }, LISTED]),
    ),
  );
  renderApp("/");

  const ongoing = await screen.findByRole("region", { name: "Právě probíhá" });
  expect(within(ongoing).getByRole("link", { name: /Volání s Janou/u })).toBeVisible();
  expect(within(ongoing).getByRole("listitem", { current: "step" })).toHaveTextContent("Nahrávání");
  expect(within(ongoing).queryByText("Porada týmu")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Porada týmu" })).toBeVisible();
});

test("earlier meetings say as much as the latest one", async () => {
  const earlier = {
    ...{ ...LISTED, id: "m2", title: "Zimní servis", overview: "Servis začne v lednu." },
    ...{ topics: ["Harmonogram"], people: ["Tomáš Horák"], openActionItems: 3 },
  };
  apiMockServer.use(
    http.get("/api/meetings", ({ response }) => response(200).json([LISTED, earlier])),
  );
  renderApp("/");

  const row = within(await screen.findByRole("region", { name: "Další schůzky" }));
  expect(row.getByRole("link", { name: "Zimní servis" })).toBeVisible();
  for (const text of [
    "Servis začne v lednu.",
    "Harmonogram",
    "Tomáš Horák",
    "3 akční body",
    "2 min",
  ]) {
    expect(row.getByText(text)).toBeVisible();
  }
  expect(row.getByRole("button", { name: /změnit sdílení/u })).toBeVisible();
});

test("the latest notes stand beside their open tasks, or their topics when nothing is left", async () => {
  let isDone = false;
  const { summary } = MEETING;
  apiMockServer.use(
    http.get("/api/meetings", ({ response }) =>
      response(200).json([{ ...LISTED, openActionItems: isDone ? 0 : 1 }]),
    ),
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({
        ...MEETING,
        summary: summary && {
          ...summary,
          actionItems: summary.actionItems.flatMap((item) => [
            item,
            { ...item, id: 6, text: "Dávno hotové", done: true },
          ]),
        },
      }),
    ),
  );
  renderApp("/");
  expect(await screen.findByText("Poslat návrh")).toBeVisible();
  expect(screen.queryByText("Dávno hotové")).not.toBeInTheDocument();

  isDone = true;
  fireEvent(window, new Event("visibilitychange"));

  expect(await screen.findByRole("heading", { name: "Témata" })).toBeVisible();
  expect(screen.queryByText("Poslat návrh")).not.toBeInTheDocument();
});

test("sharing is changed right on a meeting's card, which then says so", async () => {
  let access: "none" | "members" | "anyone" = "none";
  apiMockServer.use(
    http.get("/api/meetings", ({ response }) =>
      response(200).json([{ ...LISTED, share: { ...SHARE, access } }]),
    ),
    http.put("/api/meetings/{meetingId}/share", async ({ request, response }) => {
      ({ access } = await request.json());
      return response(204).empty();
    }),
  );
  const { history } = renderApp("/");

  await userEvent.click(await screen.findByRole("button", { name: /Soukromé/u }));
  await userEvent.click(await screen.findByRole("radio", { name: /Kdokoli s odkazem/u }));
  await userEvent.keyboard("{Escape}");

  expect(await screen.findByRole("button", { name: /Sdílené odkazem/u })).toBeVisible();
  expect(history.location.pathname).toBe("/");
});

test("the first steps lead from installing the extension to connecting it", async () => {
  apiMockServer.use(http.get("/api/meetings", ({ response }) => response(200).json([])));
  renderApp("/");
  expect(
    await screen.findByRole("link", { name: /Internetového obchodu Chrome/u }),
  ).toHaveAttribute("href", `https://chromewebstore.google.com/detail/${settings.extension.id}`);
  expect(screen.queryByRole("link", { name: "Připojit rozšíření" })).not.toBeInTheDocument();

  installExtension();
  // People come back from the browser's page with extensions.
  fireEvent(window, new Event("visibilitychange"));

  expect(await screen.findByText("Rozšíření je nainstalované")).toBeVisible();
  expect(
    screen.queryByRole("link", { name: /Internetového obchodu Chrome/u }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Připojit rozšíření" })).toHaveAttribute(
    "href",
    `chrome-extension://${settings.extension.id}/connection.html?server=http%3A%2F%2Flocalhost%3A3000`,
  );

  document.documentElement.setAttribute(EXTENSION, settings.extension.version);

  expect(await screen.findByText("Rozšíření je připojené")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Připojit rozšíření" })).not.toBeInTheDocument();
});

test("the overview asks to connect an extension that records elsewhere", async () => {
  installExtension();
  renderApp("/");
  expect(await screen.findByRole("link", { name: "Připojit rozšíření" })).toBeVisible();
});

test("the overview asks to replace an extension that is too old, and is silent about others", async () => {
  document.documentElement.setAttribute(EXTENSION, "0.0.1");
  renderApp("/");
  expect(await screen.findByRole("link", { name: "Aktualizovat" })).toBeVisible();

  // Not the newest one, which the store may still be reviewing.
  document.documentElement.setAttribute(EXTENSION, settings.extension.minimumVersion);

  await waitFor(() =>
    expect(screen.queryByRole("link", { name: "Aktualizovat" })).not.toBeInTheDocument(),
  );

  // From a server that was updated earlier. Numbers count, not letters.
  document.documentElement.setAttribute(EXTENSION, "10.0.0");
  await screen.findByRole("link", { name: /Porada týmu/u });
  expect(screen.queryByRole("link", { name: "Aktualizovat" })).not.toBeInTheDocument();
});

test("only an extension that was added by hand is said not to update itself", async () => {
  document.documentElement.setAttribute(EXTENSION, "0.0.1");
  installExtension();
  renderApp("/settings/extension");
  expect(await screen.findByText(/Prohlížeč rozšíření aktualizuje sám/u)).toBeVisible();
  expect(screen.queryByText(/Přidali jste ho ručně/u)).not.toBeInTheDocument();

  installExtension({ isManual: true });
  fireEvent(window, new Event("visibilitychange"));

  expect(await screen.findByText(/Přidali jste ho ručně/u)).toBeVisible();
  expect(screen.queryByText(/Prohlížeč rozšíření aktualizuje sám/u)).not.toBeInTheDocument();
});

test("an outage is announced while the page stays, and its end refreshes the page", async () => {
  let isDown = true;
  apiMockServer.use(
    http.get("/api/health", ({ response }) =>
      isDown
        ? response.untyped(HttpResponse.error())
        : response(200).json({ status: "ok", app: "tlaf" }),
    ),
  );
  renderApp("/");
  expect(await screen.findByText(/Server neodpovídá/u)).toBeVisible();
  expect(await screen.findByRole("link", { name: "Porada týmu" })).toBeVisible();

  isDown = false;
  const changed = { ...LISTED, title: "Přejmenovaná porada" };
  apiMockServer.use(http.get("/api/meetings", ({ response }) => response(200).json([changed])));
  // Asks about the server at once instead of in a while.
  fireEvent(window, new Event("visibilitychange"));

  expect(await screen.findByRole("link", { name: /Přejmenovaná porada/u })).toBeVisible();
  expect(screen.queryByText(/Server neodpovídá/u)).not.toBeInTheDocument();
});

test("after a change of account in another tab, nothing of the first one is shown", async () => {
  renderApp("/");
  expect(await screen.findByRole("link", { name: /Porada týmu/u })).toBeVisible();

  apiMockServer.use(
    http.get("/api/me", ({ response }) => response(200).json({ ...USER, id: 2, name: "Boris" })),
    // Slower than the answer about who is signed in.
    http.get("/api/meetings", async ({ response }) => {
      await delay("infinite");
      return response(200).json([]);
    }),
  );
  fireEvent(window, new Event("visibilitychange"));

  expect(await screen.findByRole("button", { name: "Účet: Boris" })).toBeVisible();
  expect(screen.queryByText("Porada týmu")).not.toBeInTheDocument();
});
