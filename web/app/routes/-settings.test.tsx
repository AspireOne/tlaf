import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { apiDefaults, USER } from "@/test/fixtures";
import { renderApp } from "@/test/test-utils";

const COLLEAGUE = { id: 2, name: "Boris Malý", email: "boris@example.com", isAdmin: false };

beforeEach(() => apiMockServer.use(...apiDefaults()));
afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset["theme"];
});

function signInAsAdmin() {
  const admin = { ...USER, isAdmin: true };
  apiMockServer.use(
    http.get("/api/me", ({ response }) => response(200).json(admin)),
    http.get("/api/users", ({ response }) => response(200).json([admin, COLLEAGUE])),
    http.get("/api/server/settings", ({ response }) => response(200).json({ audioDays: 30 })),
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
  renderApp("/settings");

  await userEvent.click(await screen.findByRole("button", { name: "Tmavý" }));
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  expect(localStorage.getItem("theme")).toBe("dark");

  await userEvent.click(screen.getByRole("button", { name: "Podle systému" }));
  expect(document.documentElement).not.toHaveAttribute("data-theme");
  expect(localStorage.getItem("theme")).toBeNull();
});

test("a wrong current password is explained in the form", async () => {
  apiMockServer.use(
    http.put("/api/me/password", ({ response }) =>
      response.untyped(
        HttpResponse.json({ code: "wrong_credentials", message: "" }, { status: 401 }),
      ),
    ),
  );
  renderApp("/settings");

  await userEvent.type(await screen.findByLabelText("Současné heslo"), "spatne");
  await userEvent.type(screen.getByLabelText("Nové heslo"), "nové dlouhé heslo");
  await userEvent.click(screen.getByRole("button", { name: "Změnit heslo" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Současné heslo nesedí.");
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
  renderApp("/settings");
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

test("keeping audio for a shorter time deletes some now, so it asks first", async () => {
  signInAsAdmin();
  const saved = vi.fn();
  apiMockServer.use(
    http.put("/api/server/settings", async ({ request, response }) => {
      saved(await request.json());
      return response(204).empty();
    }),
  );
  renderApp("/settings");
  const days = await screen.findByLabelText("Kolik dní uchovávat zvuk");
  await waitFor(() => expect(days).toHaveValue(30));

  await userEvent.clear(days);
  await userEvent.type(days, "7{Enter}");
  const dialog = await screen.findByRole("dialog", { name: "Smazat starší zvuk?" });
  expect(saved).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole("button", { name: "Zkrátit a smazat" }));

  await waitFor(() => expect(saved.mock.calls).toEqual([[{ audioDays: 7 }]]));
});

test("an administrator hands over a new password, and cannot lock themselves out", async () => {
  signInAsAdmin();
  apiMockServer.use(
    http.post("/api/users/{userId}/password", ({ params, response }) =>
      response(200).json({ password: `new-password-of-${params.userId}` }),
    ),
  );
  renderApp("/settings");
  const options = await screen.findAllByRole("button", { name: /^Možnosti/u });
  expect(options).toHaveLength(1);

  await userEvent.click(await screen.findByRole("button", { name: "Možnosti: Boris Malý" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Vytvořit nové heslo" }));
  await userEvent.click(await screen.findByRole("button", { name: "Vytvořit heslo" }));

  expect(await screen.findByLabelText("Nové heslo: Boris Malý")).toHaveValue("new-password-of-2");
});
