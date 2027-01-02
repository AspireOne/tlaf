import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { beforeEach, expect, onTestFinished, test, vi, type MockInstance } from "vitest";

import { apiMockServer, http } from "@/test/api-mock-server";
import { apiDefaults, LISTED, MEETING, SHARE } from "@/test/fixtures";
import { renderApp } from "@/test/test-utils";

import type { components } from "@generated/api/schema";

const error = (status: 401 | 404, code: components["schemas"]["Error"]["code"]) => () =>
  HttpResponse.json({ code, message: "" }, { status });

let play: MockInstance<HTMLMediaElement["play"]>;

/** The page's player, once something was played. */
function playedAudio(): HTMLMediaElement {
  const audio = play.mock.contexts[0];
  if (!(audio instanceof HTMLMediaElement)) throw new Error("Nothing was played");
  return audio;
}

beforeEach(() => {
  // jsdom has the element, but plays nothing.
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  apiMockServer.use(...apiDefaults());
});

test("somebody signed out is led to Google, with the way back", async () => {
  apiMockServer.use(
    http.get("/api/me", ({ response }) => response.untyped(error(401, "signed_out")())),
  );
  renderApp("/meetings/m1?at=65000");

  expect(await screen.findByRole("link", { name: "Přihlásit se přes Google" })).toHaveAttribute(
    "href",
    `/api/session/google?next=${encodeURIComponent("/meetings/m1?at=65000")}`,
  );
});

test("somebody without an account can read what happens to recordings", async () => {
  apiMockServer.use(
    http.get("/api/me", ({ response }) => response.untyped(error(401, "signed_out")())),
  );
  renderApp("/sign-in");

  await userEvent.click(await screen.findByRole("link", { name: "Zásady ochrany soukromí" }));

  expect(await screen.findByText(/Firma s\.r\.o\./u)).toBeVisible();
  expect(screen.getByText(/po 30 dnech/u)).toBeVisible();
});

test("the privacy policy admits that nobody has filled in who runs the server", async () => {
  apiMockServer.use(
    http.get("/api/privacy", ({ response }) =>
      response(200).json({ operator: null, audioDays: 365 }),
    ),
  );
  renderApp("/privacy");

  expect(await screen.findByText("Provozovatel není uvedený")).toBeVisible();
});

test("coming back from Google leads on to the page somebody wanted", async () => {
  const { history } = renderApp("/sign-in?next=%2Fmeetings%2Fm1&result=signed_in");

  expect(await screen.findByText("Domluvili jsme se na pátku.")).toBeVisible();
  expect(history.location.pathname).toBe("/meetings/m1");
});

test.each([
  [{ domain: null, isEmpty: false }, /musí přidat správce/u],
  [{ domain: "firma.cz", isEmpty: false }, /Stačí účet Google z firma\.cz/u],
  // Nobody is here who could add them.
  [{ domain: null, isEmpty: true }, /Správcem bude první/u],
])("the sign-in page says who may join: %o", async (rules, text) => {
  apiMockServer.use(http.get("/api/access/newcomers", ({ response }) => response(200).json(rules)));
  renderApp("/sign-in");

  expect(await screen.findByText(text)).toBeVisible();
  expect(screen.getByRole("link", { name: "Přihlásit se přes Google" })).toBeVisible();
});

test("somebody without access is told so, and can try another account", async () => {
  renderApp("/sign-in?next=%2Fmeetings&result=no_access");

  expect(await screen.findByRole("alert")).toHaveTextContent("nemá přístup");
  expect(screen.getByRole("link", { name: "Přihlásit se přes Google" })).toHaveAttribute(
    "href",
    "/api/session/google?next=%2Fmeetings",
  );
});

test.each(["https://evil.example", "//evil.example", String.raw`/\evil.example`])(
  "signing in cannot lead people to %s",
  async (next) => {
    apiMockServer.use(http.get("/api/meetings", ({ response }) => response(200).json([])));
    const { history } = renderApp(`/sign-in?next=${encodeURIComponent(next)}&result=signed_in`);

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

test("a recording that failed to load is loaded again on the next play", async () => {
  renderApp("/meetings/m1");
  const playButton = await screen.findByRole("button", { name: "Přehrát" });
  await userEvent.click(playButton);
  const audio = playedAudio();
  Object.defineProperty(audio, "error", { value: { code: 2 } });

  fireEvent.error(audio);
  expect(await screen.findByText(/Nahrávku se nepodařilo načíst/u)).toBeVisible();
  const failedSrc = audio.src;

  await userEvent.click(playButton);
  expect(audio.src).not.toBe(failedSrc);
  expect(play).toHaveBeenCalledTimes(2);
});

test("a new recording replaces the loaded one, and playback stays where it was", async () => {
  let meeting = { ...MEETING, audioPending: true };
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) => response(200).json(meeting)),
  );
  renderApp("/meetings/m1?at=65000");
  await userEvent.click(await screen.findByRole("button", { name: "Přehrát" }));
  const audio = playedAudio();
  const oldSrc = audio.src;

  meeting = { ...MEETING, durationMs: 180_000 };
  fireEvent(window, new Event("visibilitychange"));

  await waitFor(() => expect(audio.src).not.toBe(oldSrc));
  fireEvent.loadedMetadata(audio);
  expect(audio.currentTime).toBe(65);
});

test("requests fail instead of waiting when the browser says that it is offline", async () => {
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) => response.untyped(HttpResponse.error())),
  );
  renderApp("/");
  const link = await screen.findByRole("link", { name: "Porada týmu" });
  onTestFinished(() => void fireEvent(window, new Event("online")));

  fireEvent(window, new Event("offline"));
  await userEvent.click(link);

  expect(await screen.findByRole("button", { name: "Zkusit znovu" })).toBeVisible();
});

test("a jump that ends a hair early still shows the paragraph it was meant for", async () => {
  renderApp("/meetings/m1");
  const transcript = await screen.findByRole("region", { name: "Přepis" });
  await userEvent.click(within(transcript).getByRole("button", { name: "Přehrát od 1:05" }));
  const audio = playedAudio();
  Object.defineProperty(audio, "readyState", { value: HTMLMediaElement.HAVE_METADATA });

  audio.currentTime = 64.999_999;
  fireEvent.timeUpdate(audio);

  expect(screen.getByRole("slider", { name: "Pozice v nahrávce" })).toHaveValue("65000");
});

/** Plays a meeting with this transcript. Returns what moves the sound on and reads the marked words. */
async function playTranscript(transcript: typeof MEETING.transcript) {
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({ ...MEETING, transcript }),
    ),
  );
  renderApp("/meetings/m1");
  await userEvent.click(await screen.findByRole("button", { name: "Přehrát" }));
  const audio = playedAudio();
  Object.defineProperty(audio, "readyState", { value: HTMLMediaElement.HAVE_METADATA });
  const frames = new Map<number, FrameRequestCallback>();
  let lastFrame = 0;
  vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation((callback) => {
    frames.set(++lastFrame, callback);
    return lastFrame;
  });
  vi.spyOn(globalThis, "cancelAnimationFrame").mockImplementation((id) => void frames.delete(id));
  onTestFinished(() => void vi.restoreAllMocks());
  fireEvent.play(audio);
  const markedWords = () => screen.queryAllByRole("mark").map((word) => word.textContent);
  return {
    audio,
    markedWords,
    /** As when the browser reports the time, which it does a few times a second. */
    reportAt: (seconds: number) => {
      audio.currentTime = seconds;
      fireEvent.timeUpdate(audio);
      return markedWords();
    },
    /** As between two reports, when only the picture is drawn again. */
    drawAt: (seconds: number) => {
      audio.currentTime = seconds;
      const due = [...frames.values()];
      frames.clear();
      act(() => due.forEach((callback) => callback(0)));
      return markedWords();
    },
  };
}

const says = (speaker: string | null, text: string, stretches: [number[], number][]) => ({
  speaker,
  text,
  startMs: stretches[0]?.[0][0] ?? 0,
  endMs: Math.max(...stretches.map(([, endMs]) => endMs)),
  stretches: stretches.map(([wordStartsMs, endMs]) => ({ endMs, wordStartsMs })),
});

test("the marked word keeps up with the sound between the browser's reports of time", async () => {
  const { audio, markedWords, reportAt, drawAt } = await playTranscript([
    says("Anna Nová", "Kdy to pošleme?", [[[0, 1000, 1200], 2000]]),
    says("Boris Malý", "V pátek.", [[[2000, 2200], 3000]]),
  ]);

  expect(reportAt(0.9)).toEqual(["Kdy"]);
  expect(drawAt(1.1)).toEqual(["to"]);
  expect(drawAt(1.3)).toEqual(["pošleme?"]);
  expect(reportAt(1.9)).toEqual(["pošleme?"]);
  expect(drawAt(2.1)).toEqual(["V"]);

  fireEvent.pause(audio);
  expect(reportAt(1.1)).toEqual(["to"]);
  expect(drawAt(1.3)).toEqual(["to"]);
  expect(markedWords()).toEqual(["to"]);
});

test("no word is marked in a pause inside a paragraph", async () => {
  const { reportAt } = await playTranscript([
    says("Anna Nová", "Dobře. Takže dál.", [
      [[1000], 1500],
      [[5000, 5400], 6000],
    ]),
  ]);

  expect(reportAt(1.2)).toEqual(["Dobře."]);
  expect(reportAt(3)).toEqual([]);
  expect(reportAt(5.5)).toEqual(["dál."]);
});

test("words are marked on when people talk over each other", async () => {
  const { reportAt } = await playTranscript([
    says("Anna Nová", "Kdy to pošleme?", [[[0, 1000, 2000], 5000]]),
    says("Boris Malý", "V pátek.", [[[2500, 3000], 4000]]),
    // Nobody could tell these two apart, so they share a paragraph.
    says(null, "Jedna dvě tři. Ano.", [
      [[10_000, 11_000, 13_000], 14_000],
      [[11_500], 12_000],
    ]),
  ]);

  expect(reportAt(3.5)).toEqual(["pošleme?", "pátek."]);
  expect(reportAt(4.5)).toEqual(["pošleme?"]);
  expect(reportAt(13.5)).toEqual(["tři."]);
  expect(reportAt(15)).toEqual([]);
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

test("a title that could not be saved stays to be tried again", async () => {
  const saved = vi.fn();
  apiMockServer.use(
    http.put("/api/meetings/{meetingId}/title", async ({ request, response }) => {
      saved(await request.json());
      return saved.mock.calls.length === 1
        ? response.untyped(HttpResponse.json({ code: "internal", message: "" }, { status: 500 }))
        : response(204).empty();
    }),
  );
  renderApp("/meetings/m1");
  const title = await screen.findByRole("textbox", { name: "Název schůzky" });

  await userEvent.clear(title);
  await userEvent.type(title, "Plán na pátek{Enter}");
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  await waitFor(() => expect(title).not.toHaveAttribute("readonly"));
  expect(title).toHaveValue("Plán na pátek");

  await userEvent.type(title, "{Enter}");
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
});

test("a link the browser refuses to copy can be copied by hand", async () => {
  const share = { ...SHARE, access: "anyone" as const, url: "http://localhost/s/token" };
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

test.each([
  ["recording", true],
  ["ready", false],
] as const)(
  "sharing a meeting that is %s warns about what is still to be said: %s",
  async (status, warns) => {
    apiMockServer.use(
      http.get("/api/meetings/{meetingId}", ({ response }) =>
        response(200).json({ ...MEETING, status }),
      ),
    );
    renderApp("/meetings/m1");

    await userEvent.click(await screen.findByRole("button", { name: /změnit sdílení/u }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryAllByText(/teprve zazní/u)).toHaveLength(warns ? 1 : 0);
  },
);

test("the notes, the tasks and the transcript are each copied from their own card", async () => {
  renderApp("/meetings/m1");
  const user = userEvent.setup();
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();

  await user.click(await screen.findByRole("button", { name: "Zkopírovat zápis" }));
  await user.click(screen.getByRole("button", { name: "Zkopírovat akční body" }));
  await user.click(screen.getByRole("button", { name: "Zkopírovat přepis" }));

  expect(write.mock.calls).toEqual([
    [expect.stringContaining("Domluvili jsme se na pátku.")],
    ["- [ ] Poslat návrh (Boris Malý)"],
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

test("a page that is not ours anymore is not shown from memory, not even in an outage", async () => {
  let answer: "meeting" | "refusal" | "failure" = "meeting";
  apiMockServer.use(
    http.get("/api/shared/{shareToken}", ({ response }) => {
      if (answer === "meeting") return response(200).json(MEETING);
      if (answer === "refusal") return response.untyped(error(404, "not_found")());
      return response.untyped(
        HttpResponse.json({ code: "internal", message: "" }, { status: 500 }),
      );
    }),
  );
  renderApp("/s/token");
  expect(await screen.findByText("Domluvili jsme se na pátku.")).toBeVisible();

  answer = "refusal";
  // Coming back to the tab reads the meeting again.
  fireEvent(window, new Event("visibilitychange"));

  expect(await screen.findByRole("alert")).toHaveTextContent("nemáte přístup");
  answer = "failure";
  fireEvent(window, new Event("visibilitychange"));

  await waitFor(() => expect(screen.getByRole("alert")).not.toHaveTextContent("nemáte přístup"));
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

test("the arrows jump after a click in the player, but not while writing the title", async () => {
  renderApp("/meetings/m1");
  await userEvent.click(await screen.findByRole("button", { name: "Přehrát" }));
  const audio = playedAudio();

  await userEvent.click(screen.getByRole("textbox", { name: "Název schůzky" }));
  await userEvent.keyboard("{ArrowRight}");
  expect(audio.currentTime).toBe(0);

  screen.getByRole("button", { name: "Přehrát" }).focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(audio.currentTime).toBe(10);

  screen.getByRole("slider", { name: "Pozice v nahrávce" }).focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(audio.currentTime).toBe(20);
});

test("a jump brings a reader who scrolled away back to what is playing", async () => {
  // jsdom has no layout: every block is out of view, as if somebody had scrolled away.
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(1000);
  const scrollTo = vi.fn();
  Element.prototype.scrollTo = scrollTo;
  onTestFinished(() => void Reflect.deleteProperty(Element.prototype, "scrollTo"));
  renderApp("/meetings/m1");
  await userEvent.click(await screen.findByRole("button", { name: "Přehrát" }));
  fireEvent.play(playedAudio());
  scrollTo.mockClear();

  // Ten seconds on, the same block still sounds.
  await userEvent.keyboard("{ArrowRight}");

  expect(scrollTo).toHaveBeenCalledOnce();
});

test("somebody who was in the call but said nothing is listed with no share", async () => {
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({ ...MEETING, people: [...MEETING.people, "Petr Tichý"] }),
    ),
  );
  renderApp("/meetings/m1");

  const people = await screen.findByRole("list", { name: "Kdo byl v hovoru" });
  const rows = within(people).getAllByRole("listitem");
  expect(rows).toHaveLength(3);
  expect(rows[2]).toHaveTextContent(/^Petr Tichý\s*0\s%$/u);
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
  const quote = {
    meetingId: "m1",
    title: "Porada týmu",
    sharedBy: null,
    startedAt: MEETING.startedAt,
  };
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
    { ...LISTED, id: "m2", title: "Školení", people: ["Jiří Dvořák"] },
  ];
  apiMockServer.use(http.get("/api/meetings", ({ response }) => response(200).json(list)));
  renderApp("/meetings");
  const user = userEvent.setup();
  const search = await screen.findByRole("searchbox");
  const titles = () => screen.getAllByRole("link", { name: /Porada|Školení/u }).length;
  expect(titles()).toBe(2);

  await user.type(search, "jiri");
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

test("a confirmed change is sent once, and its dialog stays until the server answers", async () => {
  const answers: ((status: 204 | 500) => void)[] = [];
  apiMockServer.use(
    http.post("/api/meetings/{meetingId}/reprocess", async ({ response }) => {
      const status = await new Promise<204 | 500>((resolve) => answers.push(resolve));
      return status === 204
        ? response(204).empty()
        : response.untyped(HttpResponse.json({ code: "internal", message: "" }, { status }));
    }),
  );
  renderApp("/meetings/m1");
  await userEvent.click(await screen.findByRole("button", { name: "Přegenerovat zápis" }));
  const dialog = await screen.findByRole("dialog");
  const confirm = within(dialog).getByRole("button", { name: "Přegenerovat" });

  await userEvent.dblClick(confirm);
  await waitFor(() => expect(answers).toHaveLength(1));
  expect(confirm).toBeDisabled();
  await userEvent.keyboard("{Escape}");
  expect(within(dialog).getByRole("button", { name: "Zrušit" })).toBeDisabled();

  // After a failure, it can be tried again.
  answers[0]?.(500);
  await waitFor(() => expect(confirm).toBeEnabled());
  await userEvent.click(confirm);
  await waitFor(() => expect(answers).toHaveLength(2));
  answers[1]?.(204);
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});

test("a new transcript is made by the server's usual model unless another is chosen", async () => {
  const started = vi.fn();
  apiMockServer.use(
    http.post("/api/meetings/{meetingId}/reprocess", async ({ request, response }) => {
      started(await request.json());
      return response(204).empty();
    }),
  );
  renderApp("/meetings/m1");

  for (const choose of [undefined, "Canary"]) {
    await userEvent.click(await screen.findByRole("button", { name: "Přegenerovat přepis" }));
    const dialog = await screen.findByRole("dialog", { name: "Přegenerovat přepis?" });
    const usual = await within(dialog).findByRole("button", { name: "Fluid Speech Pro" });
    expect(usual).toHaveAttribute("aria-pressed", "true");
    if (choose != null) {
      await userEvent.click(within(dialog).getByRole("button", { name: choose }));
    }
    await userEvent.click(within(dialog).getByRole("button", { name: "Přegenerovat" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  }

  expect(started.mock.calls).toEqual([
    [{ from: "transcript", transcriptionModel: "fluid-speech-pro" }],
    [{ from: "transcript", transcriptionModel: "canary" }],
  ]);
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
  const dialog = await screen.findByRole("dialog");
  // The model may be what failed.
  await userEvent.click(await within(dialog).findByRole("button", { name: "Canary" }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Přegenerovat" }));

  await waitFor(() =>
    expect(started.mock.calls).toEqual([[{ from: "transcript", transcriptionModel: "canary" }]]),
  );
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

test("the access of a link changes again only once the last change is confirmed", async () => {
  let access = SHARE.access;
  const answers: (() => void)[] = [];
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({ ...MEETING, share: { ...SHARE, access } }),
    ),
    http.put("/api/meetings/{meetingId}/share", async ({ request, response }) => {
      const body = await request.json();
      await new Promise<void>((resolve) => answers.push(resolve));
      ({ access } = body);
      return response(204).empty();
    }),
  );
  renderApp("/meetings/m1");
  await userEvent.click(await screen.findByRole("button", { name: /změnit sdílení/u }));

  await userEvent.click(await screen.findByRole("radio", { name: /Kdokoli s odkazem/u }));
  expect(screen.getByRole("button", { name: "Zkopírovat odkaz" })).toBeDisabled();
  await waitFor(() => expect(answers).toHaveLength(1));
  await userEvent.click(screen.getByRole("radio", { name: /Jen přidaní lidé/u }));
  // What was not sent must not look as if it were.
  expect(screen.getByRole("radio", { name: /Kdokoli s odkazem/u })).toBeChecked();
  answers[0]?.();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Zkopírovat odkaz" })).toBeEnabled(),
  );

  await userEvent.click(screen.getByRole("radio", { name: /Jen přidaní lidé/u }));
  await waitFor(() => expect(answers).toHaveLength(2));
  answers[1]?.();
  await waitFor(() => expect(access).toBe("none"));
});

test("the owner adds somebody from the call, picks another by name, and removes them", async () => {
  const jan = { id: 2, name: "Jan Novák", email: "jan@example.com", pictureUrl: null };
  const petr = { id: 3, name: "Petr Svoboda", email: "petr@example.com", pictureUrl: null };
  const added = new Set<number>();
  const people = [jan, petr];
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({
        ...MEETING,
        share: { ...SHARE, readers: people.filter(({ id }) => added.has(id)) },
      }),
    ),
    http.get("/api/meetings/{meetingId}/colleagues", ({ response }) =>
      response(200).json([
        { ...jan, wasInCall: true },
        { ...petr, wasInCall: false },
      ]),
    ),
    http.put("/api/meetings/{meetingId}/readers/{userId}", ({ params, response }) => {
      added.add(Number(params.userId));
      return response(204).empty();
    }),
    http.delete("/api/meetings/{meetingId}/readers/{userId}", ({ params, response }) => {
      added.delete(Number(params.userId));
      return response(204).empty();
    }),
  );
  renderApp("/meetings/m1");
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /změnit sdílení/u }));

  await user.click(await screen.findByRole("button", { name: "Přidat Jan Novák" }));
  await user.type(screen.getByRole("combobox", { name: "Přidat člověka" }), "svoboda");
  await user.click(await screen.findByRole("option", { name: /Petr Svoboda/u }));
  await user.click(await screen.findByRole("button", { name: "Odebrat Jan Novák" }));

  await waitFor(() => expect([...added]).toEqual([petr.id]));
  expect(await screen.findByRole("button", { name: "Odebrat Petr Svoboda" })).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Přidat člověka" })).toHaveValue("");
});

test("a colleague's meeting is for reading, and can be taken off the list", async () => {
  const left = vi.fn();
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({ ...MEETING, ownerName: "Jan Novák", share: null }),
    ),
    http.delete("/api/meetings/{meetingId}/readers/{userId}", ({ params, response }) => {
      left(params);
      return response(204).empty();
    }),
  );
  const { history } = renderApp("/meetings/m1");

  expect(await screen.findByText("Sdílí Jan Novák")).toBeVisible();
  expect(screen.getByRole("heading", { level: 1, name: "Porada týmu" })).toBeVisible();
  for (const name of [/změnit sdílení/u, /^Přegenerovat/u]) {
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  }
  await userEvent.click(screen.getByRole("button", { name: "Další možnosti" }));
  expect(screen.queryByRole("menuitem", { name: "Smazat schůzku" })).not.toBeInTheDocument();
  await userEvent.click(await screen.findByRole("menuitem", { name: "Odebrat ze seznamu" }));

  await waitFor(() => expect(history.location.pathname).toBe("/"));
  expect(left).toHaveBeenCalledWith({ meetingId: "m1", userId: "1" });
});

test("people can be removed even when the list of colleagues does not load", async () => {
  const removed = vi.fn();
  const reader = { id: 2, name: "Jan Novák", email: "jan@example.com", pictureUrl: null };
  apiMockServer.use(
    http.get("/api/meetings/{meetingId}", ({ response }) =>
      response(200).json({ ...MEETING, share: { ...SHARE, readers: [reader] } }),
    ),
    http.get("/api/meetings/{meetingId}/colleagues", ({ response }) =>
      response.untyped(HttpResponse.json({ code: "internal", message: "" }, { status: 500 })),
    ),
    http.delete("/api/meetings/{meetingId}/readers/{userId}", ({ params, response }) => {
      removed(params.userId);
      return response(204).empty();
    }),
  );
  renderApp("/meetings/m1");
  await userEvent.click(await screen.findByRole("button", { name: /změnit sdílení/u }));

  await userEvent.click(await screen.findByRole("button", { name: "Odebrat Jan Novák" }));

  await waitFor(() => expect(removed).toHaveBeenCalledWith("2"));
});
