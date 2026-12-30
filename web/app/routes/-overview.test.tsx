import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settings } from "@tlaf/settings";
import { delay, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { installExtension } from "@/test/extension";
import { apiDefaults, LISTED, TASK, USER, SHARE } from "@/test/fixtures";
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

test("a task checked off by mistake can be taken back", async () => {
  const saved = vi.fn();
  apiMockServer.use(
    http.put(
      "/api/meetings/{meetingId}/action-items/{actionItemId}",
      async ({ request, params, response }) => {
        saved(params.meetingId, params.actionItemId, await request.json());
        return response(204).empty();
      },
    ),
  );
  renderApp("/");

  await userEvent.click(await screen.findByRole("checkbox", { name: "Poslat návrh" }));
  await userEvent.click(await screen.findByRole("button", { name: "Vrátit" }));

  await waitFor(() =>
    expect(saved.mock.calls).toEqual([
      ["m1", "5", { done: true }],
      ["m1", "5", { done: false }],
    ]),
  );
});

test("a task is removed only after a confirmation", async () => {
  const removed = vi.fn();
  apiMockServer.use(
    http.delete("/api/meetings/{meetingId}/action-items/{actionItemId}", ({ params, response }) => {
      removed(params.meetingId, params.actionItemId);
      return response(204).empty();
    }),
  );
  renderApp("/tasks");

  await userEvent.click(await screen.findByRole("button", { name: "Odebrat úkol: Poslat návrh" }));
  const dialog = await screen.findByRole("dialog", { name: "Odebrat úkol?" });
  expect(removed).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole("button", { name: "Odebrat" }));

  await waitFor(() => expect(removed.mock.calls).toEqual([["m1", "5"]]));
});

test("one's own tasks are found although Meet and the account write the name differently", async () => {
  const items = [TASK, { ...TASK, id: 6, text: "Zavolat klientovi", assignee: "anna nova" }];
  apiMockServer.use(
    http.get("/api/action-items", ({ response }) => response(200).json({ items, hasMore: false })),
  );
  renderApp("/tasks");
  expect(await screen.findAllByRole("checkbox")).toHaveLength(2);

  await userEvent.click(screen.getByRole("button", { name: "Jen moje" }));

  expect(screen.getByRole("checkbox")).toHaveAccessibleName("Zavolat klientovi");
});

test("tasks stand next to the meeting they come from, with who was there and who can see it", async () => {
  const readers = [{ id: 2, name: "Cyril Dlouhý", email: "cyril@example.com", pictureUrl: null }];
  apiMockServer.use(
    http.get("/api/meetings", ({ response }) =>
      response(200).json([
        { ...LISTED, share: { ...SHARE, readers } },
        { ...LISTED, id: "m2", title: "Bez úkolů" },
      ]),
    ),
  );
  renderApp("/tasks");

  const people = await screen.findByRole("region", { name: "Účastníci" });
  expect(within(people).getByText("Boris Malý")).toBeVisible();
  const sharing = screen.getByRole("region", { name: "Sdílení" });
  expect(within(sharing).getByText("Cyril Dlouhý")).toBeVisible();
  expect(within(sharing).getByRole("button", { name: /změnit sdílení/u })).toBeVisible();
  expect(screen.queryByText("Bez úkolů")).not.toBeInTheDocument();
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

test("the tasks of a meeting that has just been finished appear by themselves", async () => {
  let isDone = false;
  apiMockServer.use(
    http.get("/api/meetings", ({ response }) =>
      response(200).json([{ ...LISTED, status: isDone ? "ready" : "summarizing" }]),
    ),
    http.get("/api/action-items", ({ response }) =>
      response(200).json({ items: isDone ? [TASK] : [], hasMore: false }),
    ),
  );
  renderApp("/");
  expect(await screen.findByText(/Nic nečeká/u)).toBeVisible();

  isDone = true;

  expect(await screen.findByRole("checkbox", { name: "Poslat návrh" })).toBeVisible();
});
