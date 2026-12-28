import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, expect, test, vi, type MockInstance } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { apiDefaults, LISTED, MEETING, USER } from "@/test/fixtures";
import { renderApp } from "@/test/test-utils";

import type { components } from "@generated/api/schema";

const error = (status: 401 | 404, code: components["schemas"]["Error"]["code"]) => () =>
  HttpResponse.json({ code, message: "" }, { status });

let play: MockInstance<HTMLMediaElement["play"]>;

beforeEach(() => {
  // jsdom has the element, but plays nothing.
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  apiMockServer.use(...apiDefaults());
});

test("signing in leads back to the page somebody wanted", async () => {
  let isSignedIn = false;
  apiMockServer.use(
    http.get("/api/me", ({ response }) =>
      isSignedIn ? response(200).json(USER) : response.untyped(error(401, "signed_out")()),
    ),
    http.post("/api/session", ({ response }) => {
      isSignedIn = true;
      return response(204).empty();
    }),
  );
  const { history } = renderApp("/meetings/m1");
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("E-mail"), "anna@example.com");
  await user.type(screen.getByLabelText("Heslo"), "dlouhé heslo");
  await user.click(screen.getByRole("button", { name: "Přihlásit se" }));

  expect(await screen.findByText("Domluvili jsme se na pátku.")).toBeVisible();
  expect(history.location.pathname).toBe("/meetings/m1");
});

test.each(["https://evil.example", "//evil.example", String.raw`/\evil.example`])(
  "a link to the sign-in page cannot lead people to %s",
  async (next) => {
    apiMockServer.use(http.post("/api/session", ({ response }) => response(204).empty()));
    apiMockServer.use(http.get("/api/meetings", ({ response }) => response(200).json([])));
    const { history } = renderApp(`/sign-in?next=${encodeURIComponent(next)}`);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("E-mail"), "anna@example.com");
    await user.type(screen.getByLabelText("Heslo"), "dlouhé heslo");
    await user.click(screen.getByRole("button", { name: "Přihlásit se" }));

    expect(await screen.findByRole("heading", { name: "Nahrajte svůj první hovor" })).toBeVisible();
    expect(history.location.href).toBe("/");
  },
);

test("a timestamp plays the recording from its moment", async () => {
  renderApp("/meetings/m1");
  const transcript = await screen.findByRole("region", { name: "Přepis" });

  await userEvent.click(within(transcript).getByRole("button", { name: "Přehrát od 1:05" }));

  expect(play).toHaveBeenCalledOnce();
  expect(play.mock.contexts[0]).toHaveProperty("currentTime", 65);
});

test("the owner checks an action item off", async () => {
  const saved = vi.fn();
  apiMockServer.use(
    http.put(
      "/api/meetings/{meetingId}/action-items/{actionItemId}",
      async ({ request, params, response }) => {
        saved(params.actionItemId, await request.json());
        return response(204).empty();
      },
    ),
  );
  renderApp("/meetings/m1");

  await userEvent.click(await screen.findByRole("checkbox", { name: "Poslat návrh" }));

  await waitFor(() => expect(saved).toHaveBeenCalledWith("5", { done: true }));
});

test("a new title is saved on Enter, an empty one is not", async () => {
  const saved = vi.fn();
  apiMockServer.use(
    http.put("/api/meetings/{meetingId}/title", async ({ request, response }) => {
      saved(await request.json());
      return response(204).empty();
    }),
  );
  renderApp("/meetings/m1");
  const user = userEvent.setup();
  const title = await screen.findByRole("textbox", { name: "Název schůzky" });

  await user.clear(title);
  await user.keyboard("{Enter}");
  expect(title).toHaveValue("Porada týmu");
  await user.clear(title);
  await user.type(title, "Plán na pátek{Enter}");

  await waitFor(() => expect(saved.mock.calls).toEqual([[{ title: "Plán na pátek" }]]));
});

test("a link the browser refuses to copy can be copied by hand", async () => {
  const share = { ...MEETING.share, access: "anyone" as const, url: "http://localhost/s/token" };
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({ ...MEETING, share }),
    ),
  );
  renderApp("/meetings/m1");
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("Refused"));

  await user.click(await screen.findByRole("button", { name: "Sdílené odkazem, změnit sdílení" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Zkopírovat odkaz" }));

  expect(await screen.findByRole("textbox", { name: /ručně/u })).toHaveValue(share.url);
});

test("the notes and the transcript are each copied from their own card", async () => {
  renderApp("/meetings/m1");
  const user = userEvent.setup();
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();

  await user.click(await screen.findByRole("button", { name: "Zkopírovat zápis" }));
  await user.click(screen.getByRole("button", { name: "Zkopírovat přepis" }));

  expect(write.mock.calls).toEqual([
    [expect.stringContaining("Domluvili jsme se na pátku.")],
    [expect.stringContaining("[1:05] Boris Malý: V pátek.")],
  ]);
});

test("a visitor of a shared link reads and plays, but changes nothing", async () => {
  apiMockServer.use(
    http.get("/api/shared/{shareToken}", ({ response }) => response(200).json(MEETING)),
  );
  renderApp("/s/token");

  expect(await screen.findByRole("heading", { name: "Porada týmu" })).toBeVisible();
  expect(screen.getByRole("checkbox", { name: "Poslat návrh" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  expect(screen.getAllByRole("button", { name: "Přehrát od 1:05" })).not.toHaveLength(0);
  expect(screen.queryByRole("button", { name: /sdílení/u })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

test("a page that is not ours anymore is not shown from memory", async () => {
  let isAllowed = true;
  apiMockServer.use(
    http.get("/api/shared/{shareToken}", ({ response }) =>
      isAllowed ? response(200).json(MEETING) : response.untyped(error(404, "not_found")()),
    ),
  );
  renderApp("/s/token");
  expect(await screen.findByText("Domluvili jsme se na pátku.")).toBeVisible();

  isAllowed = false;
  // Coming back to the tab reads the meeting again.
  fireEvent(window, new Event("visibilitychange"));

  expect(await screen.findByRole("alert")).toHaveTextContent("nemáte přístup");
  expect(screen.queryByText("Domluvili jsme se na pátku.")).not.toBeInTheDocument();
});

test("a shared link that needs an account asks to sign in", async () => {
  apiMockServer.use(
    http.get("/api/shared/{shareToken}", ({ response }) =>
      response.untyped(error(401, "signed_out")()),
    ),
  );
  const { history } = renderApp("/s/token");

  await screen.findByRole("heading", { name: "Přihlášení" });
  expect(history.location.search).toContain("next");
});

test("without audio, timestamps are plain text and there is no player", async () => {
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({ ...MEETING, hasAudio: false, audioDeleted: true }),
    ),
  );
  renderApp("/meetings/m1");

  const transcript = await screen.findByRole("region", { name: "Přepis" });
  expect(within(transcript).getByText("1:05")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Přehrát/u })).not.toBeInTheDocument();
});

test("search finds what was said and opens the meeting at that moment", async () => {
  const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
  const quote = { meetingId: "m1", title: "Porada týmu", startedAt: MEETING.startedAt };
  apiMockServer.use(
    http.get("/api/meetings", ({ response }) => response(200).json([LISTED])),
    http.get("/api/transcripts/search", ({ query, response }) =>
      response(200).json(
        query.get("words") === "patek"
          ? [{ ...quote, startMs: 65_000, speaker: "Boris Malý", text: "V pátek." }]
          : [],
      ),
    ),
  );
  renderApp("/meetings");

  await userEvent.type(await screen.findByRole("searchbox"), "patek");
  await userEvent.click(await screen.findByRole("link", { name: /1:05.*V pátek\..*Boris Malý/u }));

  const transcript = await screen.findByRole("region", { name: "Přepis" });
  const current = within(transcript).getByRole("listitem", { current: true });
  expect(current).toHaveTextContent("V pátek.");
  expect(scrollIntoView.mock.contexts).toEqual([current]);
});

test("search finds a meeting by its title or people, without Czech accents", async () => {
  const list = [
    { ...LISTED, id: "m1", title: "Porada týmu", people: ["Boris Malý"] },
    { ...LISTED, id: "m2", title: "Školení", people: ["Řehoř Žák"] },
  ];
  apiMockServer.use(http.get("/api/meetings", ({ response }) => response(200).json(list)));
  renderApp("/meetings");
  const user = userEvent.setup();
  const search = await screen.findByRole("searchbox");
  const titles = () => screen.getAllByRole("link", { name: /Porada|Školení/u }).length;
  expect(titles()).toBe(2);

  await user.type(search, "rehor");
  expect(screen.getByRole("link", { name: /Školení/u })).toBeVisible();
  expect(titles()).toBe(1);
  await user.clear(search);
  await user.type(search, "tymu boris");
  expect(screen.getByRole("link", { name: /Porada týmu/u })).toBeVisible();
  expect(titles()).toBe(1);
});

test("rewriting the notes replaces checked tasks, so it asks first", async () => {
  const started = vi.fn();
  apiMockServer.use(
    http.post("/api/meetings/{meetingId}/reprocess", async ({ request, response }) => {
      started(await request.json());
      return response(204).empty();
    }),
  );
  renderApp("/meetings/m1");

  await userEvent.click(await screen.findByRole("button", { name: "Přegenerovat zápis" }));
  const dialog = await screen.findByRole("dialog", { name: "Přegenerovat zápis?" });
  expect(started).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole("button", { name: "Přegenerovat" }));

  await waitFor(() => expect(started.mock.calls).toEqual([[{ from: "summary" }]]));
});

test("a recording that could not be transcribed can be tried again", async () => {
  const started = vi.fn();
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({ ...MEETING, status: "failed", transcript: [], summary: null }),
    ),
    http.post("/api/meetings/{meetingId}/reprocess", async ({ request, response }) => {
      started(await request.json());
      return response(204).empty();
    }),
  );
  renderApp("/meetings/m1");

  await userEvent.click(await screen.findByRole("button", { name: "Zkusit znovu" }));

  await waitFor(() => expect(started.mock.calls).toEqual([[{ from: "transcript" }]]));
});

test("a meeting that waits for a service says that nothing is lost", async () => {
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({
        ...MEETING,
        ...{ status: "summarizing", summary: null, waitsForService: true },
      }),
    ),
  );
  renderApp("/meetings/m1");

  expect(await screen.findByText(/Nic se neztratilo/u)).toBeVisible();
});
