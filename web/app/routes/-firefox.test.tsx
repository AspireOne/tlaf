import { screen, waitFor } from "@testing-library/react";
import { settings } from "@tlaf/settings";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { apiDefaults } from "@/test/fixtures";
import { renderApp } from "@/test/test-utils";

// Before the app loads, which looks at it once.
vi.hoisted(() => {
  const value = "Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0";
  Object.defineProperty(navigator, "userAgent", { value, configurable: true });
});

const EXTENSION = "data-tlaf-extension";

beforeEach(() => apiMockServer.use(...apiDefaults()));
afterEach(() => document.documentElement.removeAttribute(EXTENSION));

test("the first steps offer Firefox its own extension, and the toolbar instead of a dead link", async () => {
  apiMockServer.use(http.get("/api/meetings", ({ response }) => response(200).json([])));
  renderApp("/");
  expect(await screen.findByRole("link", { name: "Přidat do Firefoxu" })).toHaveAttribute(
    "href",
    `${settings.extension.site}/tlaf.xpi`,
  );
  expect(screen.getByText(/na ikonu Tl;Af v liště/u)).toBeVisible();
  expect(screen.queryByRole("link", { name: "Připojit rozšíření" })).not.toBeInTheDocument();

  document.documentElement.setAttribute(EXTENSION, settings.extension.version);

  expect(await screen.findByText("Rozšíření je připojené")).toBeVisible();
});

test("the settings of a connected extension have no link that Firefox could not follow", async () => {
  document.documentElement.setAttribute(EXTENSION, settings.extension.version);
  renderApp("/settings/extension");
  expect(await screen.findByText(/Připojení změníte kliknutím na ikonu/u)).toBeVisible();
  await waitFor(() =>
    expect(screen.queryByRole("link", { name: "Spravovat připojení" })).not.toBeInTheDocument(),
  );
});
