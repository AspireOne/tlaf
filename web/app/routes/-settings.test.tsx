import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { apiDefaults, USER } from "@/test/fixtures";
import { renderApp } from "@/test/test-utils";

const COLLEAGUE = {
  id: 2,
  name: "Boris Malý",
  email: "boris@example.com",
  pictureUrl: null,
  isAdmin: false,
  isActive: true,
};

beforeEach(() => apiMockServer.use(...apiDefaults()));
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  delete document.documentElement.dataset["theme"];
});

function signInAsAdmin() {
  const admin = { ...USER, isAdmin: true };
  apiMockServer.use(
    http.get("/api/me", ({ response }) => response(200).json(admin)),
    http.get("/api/users", ({ response }) =>
      response(200).json([{ ...admin, isActive: true }, COLLEAGUE]),
    ),
    http.get("/api/access", ({ response }) => response(200).json({ domain: null, waiting: [] })),
    http.get("/api/server/status", ({ response }) =>
      response(200).json({
        speechWorkerReady: true,
        languageModelReady: false,
        languageModelBalance: "0.00 USD",
        freeDiskBytes: 80e9,
        totalDiskBytes: 100e9,
        lastBackup: "2026-11-02",
      }),
    ),
  );
}

test("a chosen theme is kept, and following the system forgets it", async () => {
  renderApp("/settings/account");

  await userEvent.click(await screen.findByRole("button", { name: "Tmavý" }));
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  expect(localStorage.getItem("theme")).toBe("dark");

  await userEvent.click(screen.getByRole("button", { name: "Podle systému" }));
  expect(document.documentElement).not.toHaveAttribute("data-theme");
  expect(localStorage.getItem("theme")).toBeNull();
});

test("saving one note preference keeps the other", async () => {
  const saved = vi.fn();
  apiMockServer.use(
    http.get("/api/me/note-preferences", ({ response }) =>
      response(200).json({ glossary: "Projekt Aurora", noteInstructions: "" }),
    ),
    http.put("/api/me/note-preferences", async ({ request, response }) => {
      saved(await request.json());
      return response(204).empty();
    }),
  );
  renderApp("/settings/notes");
  const instructions = await screen.findByLabelText("Vlastní pokyny");
  await waitFor(() => expect(instructions).toBeEnabled());

  await userEvent.type(instructions, "Piš stručně.");
  await userEvent.click(screen.getByRole("button", { name: "Uložit" }));

  await waitFor(() =>
    expect(saved).toHaveBeenCalledWith({
      glossary: "Projekt Aurora",
      noteInstructions: "Piš stručně.",
    }),
  );
});

test("what is typed while note preferences are being saved is not silently lost", async () => {
  const server = { glossary: "", noteInstructions: "" };
  const answer = Promise.withResolvers<null>();
  apiMockServer.use(
    http.get("/api/me/note-preferences", ({ response }) => response(200).json(server)),
    http.put("/api/me/note-preferences", async ({ request, response }) => {
      Object.assign(server, await request.json());
      await answer.promise;
      return response(204).empty();
    }),
  );
  renderApp("/settings/notes");
  const instructions = await screen.findByLabelText("Vlastní pokyny");
  await waitFor(() => expect(instructions).toBeEnabled());
  await userEvent.type(instructions, "Piš stručně.");
  await userEvent.click(screen.getByRole("button", { name: "Uložit" }));

  await userEvent.type(instructions, " A česky.");
  const shown = "Piš stručně.";
  expect(instructions).toHaveValue(shown);
  answer.resolve(null);

  await waitFor(() => expect(instructions).not.toHaveAttribute("readonly"));
  expect(instructions).toHaveValue(shown);
  await userEvent.type(instructions, " A česky.");
  expect(instructions).toHaveValue("Piš stručně. A česky.");
});

test("leaving with unsaved note preferences asks first", async () => {
  const { history } = renderApp("/settings/notes");
  const instructions = await screen.findByLabelText("Vlastní pokyny");
  await waitFor(() => expect(instructions).toBeEnabled());
  await userEvent.type(instructions, "Piš stručně.");
  const leave = async () => userEvent.click(screen.getByRole("link", { name: "Účet" }));

  await leave();
  const dialog = await screen.findByRole("dialog", { name: "Zahodit neuložené změny?" });
  await userEvent.click(within(dialog).getByRole("button", { name: "Zrušit" }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(instructions).toHaveValue("Piš stručně.");

  await leave();
  await userEvent.click(await screen.findByRole("button", { name: "Zahodit změny" }));
  await waitFor(() => expect(history.location.pathname).toBe("/settings/account"));
});

test("settings for everybody are only for administrators", async () => {
  const { history } = renderApp("/settings/people");

  expect(await screen.findByLabelText("Jméno a příjmení")).toBeVisible();
  expect(history.location.pathname).toBe("/settings/account");
  expect(screen.queryByRole("link", { name: "Lidé" })).not.toBeInTheDocument();
});

test("a backup that stopped being made is pointed out", async () => {
  signInAsAdmin();
  const overdue = /^poslední .*, měla by být/u;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-03T12:00:00Z") });
  const { unmount } = renderApp("/settings/server");
  expect(await screen.findByText(/^poslední /u)).not.toHaveTextContent(overdue);
  unmount();

  vi.setSystemTime(new Date("2026-11-06T12:00:00Z"));
  renderApp("/settings/server");
  expect(await screen.findByText(overdue)).toBeVisible();
});

test("choosing another speech model saves only that", async () => {
  signInAsAdmin();
  const saved = vi.fn();
  apiMockServer.use(
    http.patch("/api/server/settings", async ({ request, response }) => {
      saved(await request.json());
      return response(204).empty();
    }),
  );
  renderApp("/settings/server");

  await userEvent.click(await screen.findByRole("radio", { name: /^Canary/u }));

  await waitFor(() => expect(saved.mock.calls).toEqual([[{ transcriptionModel: "canary" }]]));
});

test("keeping audio for a shorter time deletes some now, so it asks first", async () => {
  signInAsAdmin();
  const saved = vi.fn();
  apiMockServer.use(
    http.patch("/api/server/settings", async ({ request, response }) => {
      saved(await request.json());
      return response(204).empty();
    }),
  );
  renderApp("/settings/server");
  const days = await screen.findByLabelText("Kolik dní uchovávat zvuk");
  await waitFor(() => expect(days).toHaveValue(30));

  await userEvent.clear(days);
  await userEvent.type(days, "7{Enter}");
  const dialog = await screen.findByRole("dialog", { name: "Smazat starší zvuk?" });
  expect(saved).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole("button", { name: "Zkrátit a smazat" }));

  await waitFor(() => expect(saved.mock.calls).toEqual([[{ audioDays: 7 }]]));
});

test("an administrator adds a person and takes them back, but cannot delete themselves", async () => {
  signInAsAdmin();
  const waiting = new Set<string>();
  apiMockServer.use(
    http.get("/api/access", ({ response }) =>
      response(200).json({ domain: null, waiting: [...waiting] }),
    ),
    http.post("/api/access/emails", async ({ request, response }) => {
      waiting.add((await request.json()).email);
      return response(204).empty();
    }),
    http.delete("/api/access/emails/{email}", ({ params, response }) => {
      waiting.delete(params.email);
      return response(204).empty();
    }),
  );
  renderApp("/settings/people");
  expect(await screen.findAllByRole("button", { name: /^Možnosti/u })).toHaveLength(1);

  await userEvent.type(screen.getByLabelText("E-mail účtu Google"), "cyril@example.com{Enter}");
  await userEvent.click(
    await screen.findByRole("button", { name: "Odebrat přístup: cyril@example.com" }),
  );

  await waitFor(() => expect(screen.queryByText("cyril@example.com")).not.toBeInTheDocument());
  expect(waiting.size).toBe(0);
});

test("an account can be deleted only once it is deactivated", async () => {
  signInAsAdmin();
  let colleague = COLLEAGUE;
  const people = [{ ...USER, isAdmin: true, isActive: true }];
  apiMockServer.use(
    http.get("/api/users", ({ response }) => response(200).json([...people, colleague])),
    http.put("/api/users/{userId}/active", async ({ request, response }) => {
      colleague = { ...colleague, ...(await request.json()) };
      return response(204).empty();
    }),
  );
  renderApp("/settings/people");
  const openMenu = async () =>
    userEvent.click(await screen.findByRole("button", { name: "Možnosti: Boris Malý" }));

  await openMenu();
  expect(await screen.findByRole("menuitem", { name: "Udělat správcem" })).toBeVisible();
  expect(screen.queryByRole("menuitem", { name: "Smazat účet" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("menuitem", { name: "Deaktivovat účet" }));
  await userEvent.click(await screen.findByRole("button", { name: "Deaktivovat" }));

  expect(await screen.findByText("deaktivovaný")).toBeVisible();
  await openMenu();
  expect(await screen.findByRole("menuitem", { name: "Smazat účet" })).toBeVisible();
});

test.each([
  ["/settings/notes", "/api/me/note-preferences"],
  ["/settings/server", "/api/server/settings"],
  ["/settings/server", "/api/server/status"],
] as const)("%s says when %s could not be read, and offers another try", async (page, path) => {
  signInAsAdmin();
  const crash = { code: "internal", message: "" } as const;
  apiMockServer.use(
    http.get(path, ({ response }) => response.untyped(HttpResponse.json(crash, { status: 500 }))),
  );
  renderApp(page);

  expect(await screen.findByRole("alert")).toHaveTextContent("Něco se pokazilo");
  expect(screen.getByRole("button", { name: "Zkusit znovu" })).toBeVisible();
});
