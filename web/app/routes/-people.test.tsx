import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { apiDefaults, LISTED, SHARE, USER } from "@/test/fixtures";
import { renderApp } from "@/test/test-utils";

const CREATED_AT = "2026-03-02T09:00:00Z";
const ADMIN = { ...USER, isAdmin: true, isActive: true, createdAt: CREATED_AT };
const COLLEAGUE = {
  id: 2,
  name: "Boris Malý",
  email: "boris@example.com",
  pictureUrl: null,
  isAdmin: false,
  isActive: true,
  createdAt: CREATED_AT,
};

beforeEach(() => apiMockServer.use(...apiDefaults()));

function signInAsAdmin() {
  apiMockServer.use(
    http.get("/api/me", ({ response }) => response(200).json({ ...USER, isAdmin: true })),
    http.get("/api/users", ({ response }) => response(200).json([ADMIN, COLLEAGUE])),
    http.get("/api/access", ({ response }) => response(200).json({ domain: null, waiting: [] })),
  );
}

test("a member sees colleagues and what they share with each other, but manages nobody", async () => {
  const fromBoris = { ownerId: COLLEAGUE.id, ownerName: COLLEAGUE.name, share: null };
  apiMockServer.use(
    http.get("/api/users", ({ response }) =>
      response(200).json([{ ...ADMIN, isAdmin: false }, COLLEAGUE]),
    ),
    http.get("/api/meetings", ({ response }) =>
      response(200).json([
        { ...LISTED, id: "m1", title: "Soukromá" },
        { ...LISTED, id: "m2", title: "Od Borise", ...fromBoris },
        { ...LISTED, id: "m3", title: "Pro Borise", share: { ...SHARE, readers: [COLLEAGUE] } },
        { ...LISTED, id: "m4", title: "Od Cyrila", ...fromBoris, ownerId: 3, ownerName: "Cyril" },
      ]),
    ),
  );
  renderApp("/");
  await userEvent.click(await screen.findByRole("link", { name: "Lidé" }));
  const people = await screen.findByRole("list", { name: "Lidé" });
  expect(within(people).queryByRole("button")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Přidat člověka" })).not.toBeInTheDocument();

  await userEvent.click(await within(people).findByRole("link", { name: "2 společné schůzky" }));

  expect(await screen.findByRole("link", { name: "Od Borise" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Pro Borise" })).toBeVisible();
  expect(screen.queryByRole("link", { name: /Soukromá|Od Cyrila/u })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("link", { name: "Zobrazit všechny schůzky" }));
  expect(await screen.findByRole("link", { name: "Soukromá" })).toBeVisible();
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
  renderApp("/people");
  expect(await screen.findAllByRole("button", { name: /^Možnosti/u })).toHaveLength(1);

  await userEvent.click(screen.getByRole("button", { name: "Přidat člověka" }));
  await userEvent.type(
    await screen.findByLabelText("E-mail účtu Google"),
    "cyril@example.com{Enter}",
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Odebrat přístup: cyril@example.com" }),
  );

  await waitFor(() => expect(screen.queryByText("cyril@example.com")).not.toBeInTheDocument());
  expect(waiting.size).toBe(0);
});

test("an account can be deleted only once it is deactivated", async () => {
  signInAsAdmin();
  let colleague = COLLEAGUE;
  apiMockServer.use(
    http.get("/api/users", ({ response }) => response(200).json([ADMIN, colleague])),
    http.put("/api/users/{userId}/active", async ({ request, response }) => {
      colleague = { ...colleague, ...(await request.json()) };
      return response(204).empty();
    }),
  );
  renderApp("/people");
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
