import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { apiDefaults, MEETING } from "@/test/fixtures";
import { renderApp } from "@/test/test-utils";

beforeEach(() => apiMockServer.use(...apiDefaults()));
// Toasts outlive the page they were shown on.
afterEach(() => void toast.dismiss());

const REQUEST = "/api/connected-apps/requests/{requestId}";

test("an app is let in only after a click that says so", async () => {
  const answered = vi.fn();
  apiMockServer.use(
    http.get(REQUEST, ({ response }) =>
      response(200).json({ name: "Claude Code", host: "claude.ai", returnsTo: null }),
    ),
    http.post(REQUEST, async ({ request, params, response }) => {
      answered(params.requestId, await request.json());
      return response(200).json({ redirectUrl: "#back-to-the-app" });
    }),
  );
  renderApp("/connect-app/r1");

  expect(await screen.findByRole("heading", { name: "Připojit Claude Code?" })).toBeVisible();
  expect(screen.getByText("claude.ai")).toBeVisible();
  expect(answered).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Povolit" }));

  expect(await screen.findByText("Hotovo")).toBeVisible();
  expect(answered.mock.calls).toEqual([["r1", { isAllowed: true }]]);
});

test("a connected app can be disconnected", async () => {
  let apps = [
    {
      ...{ id: 7, name: "Codex", host: "chatgpt.com" },
      ...{ createdAt: "2026-11-02T09:00:00Z", lastUsedAt: null },
    },
  ];
  apiMockServer.use(
    http.get("/api/connected-apps", ({ response }) => response(200).json(apps)),
    http.delete("/api/connected-apps/{appId}", ({ params, response }) => {
      apps = apps.filter(({ id }) => id !== Number(params.appId));
      return response(204).empty();
    }),
  );
  renderApp("/settings/apps");
  const list = await screen.findByRole("list", { name: "Připojené aplikace" });
  expect(within(list).getByText("chatgpt.com")).toBeVisible();

  await userEvent.click(within(list).getByRole("button", { name: "Odpojit: Codex" }));

  await waitFor(() => expect(list).not.toBeInTheDocument());
  expect(screen.getByText("Zatím žádná.")).toBeVisible();
});

test("copying says that AI apps can read meetings, and leads to how", async () => {
  apiMockServer.use(http.get("/api/connected-apps", ({ response }) => response(200).json([])));
  const { history } = renderApp("/meetings/m1");
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();

  await user.click(await screen.findByRole("button", { name: "Zkopírovat zápis" }));
  await user.click(await screen.findByRole("button", { name: "Jak na to" }));

  await waitFor(() => expect(history.location.pathname).toBe("/settings/apps"));
});

test("a visitor of a shared link is not told to connect an AI app", async () => {
  apiMockServer.use(
    http.get("/api/shared/{shareToken}", ({ response }) => response(200).json(MEETING)),
  );
  renderApp("/s/token");
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();

  await user.click(await screen.findByRole("button", { name: "Zkopírovat zápis" }));

  expect(await screen.findByText("Zápis je zkopírovaný")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Jak na to" })).not.toBeInTheDocument();
});
