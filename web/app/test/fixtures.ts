import { http } from "./api-mock-server";

import type { components } from "@generated/api/schema";

type Schemas = components["schemas"];

export const USER: Schemas["User"] = {
  id: 1,
  name: "Anna Nová",
  email: "anna@example.com",
  pictureUrl: null,
  isAdmin: false,
};

export const SHARE: Schemas["Share"] = {
  access: "none",
  url: "https://tlaf.test/s/token",
  readers: [],
};

export const MEETING: Schemas["Meeting"] = {
  id: "m1",
  title: "Porada týmu",
  status: "ready",
  startedAt: "2026-11-02T09:00:00Z",
  durationMs: 120_000,
  hasAudio: true,
  audioDeleted: false,
  audioExpiresAt: "2026-12-02T09:00:00Z",
  transcribedMs: 120_000,
  audioPending: false,
  waitsForService: false,
  transcript: [
    { speaker: "Anna Nová", startMs: 0, endMs: 5000, text: "Kdy to pošleme?" },
    { speaker: "Boris Malý", startMs: 65_000, endMs: 70_000, text: "V pátek." },
  ],
  summary: {
    overview: "Domluvili jsme se na pátku.",
    actionItems: [
      { id: 5, text: "Poslat návrh", assignee: "Boris Malý", atMs: 65_000, done: false },
    ],
    topics: [{ heading: "Termín", points: [{ text: "Rozhodnuto: pátek.", atMs: 65_000 }] }],
  },
  ownerName: "Anna Nová",
  share: SHARE,
  transcriptionModel: "fluid-speech-pro",
};

export const LISTED: Schemas["MeetingListItem"] = {
  ...MEETING,
  overview: "Domluvili jsme se na pátku.",
  people: ["Anna Nová", "Boris Malý"],
  topics: ["Termín"],
  openActionItems: 1,
};

export const TASK: Schemas["MeetingActionItem"] = {
  id: 5,
  text: "Poslat návrh",
  assignee: "Boris Malý",
  atMs: 65_000,
  done: false,
  meetingId: "m1",
  meetingTitle: "Porada týmu",
  meetingStartedAt: "2026-11-02T09:00:00Z",
};

const SERVER_SETTINGS: Schemas["ServerSettings"] = {
  audioDays: 30,
  notesModel: "deepseek-flash-high",
  transcriptionModel: "fluid-speech-pro",
};

/** Anna is signed in and has one finished meeting. */
export const apiDefaults = () => [
  http.get("/api/health", ({ response }) => response(200).json({ status: "ok", app: "tlaf" })),
  http.get("/api/me", ({ response }) => response(200).json(USER)),
  http.get("/api/access/newcomers", ({ response }) =>
    response(200).json({ domain: null, isEmpty: false }),
  ),
  http.get("/api/privacy", ({ response }) =>
    response(200).json({
      operator: { name: "Firma s.r.o.", email: "soukromi@example.com" },
      audioDays: 30,
    }),
  ),
  http.get("/api/server/settings", ({ response }) => response(200).json(SERVER_SETTINGS)),
  http.get("/api/meetings", ({ response }) => response(200).json([LISTED])),
  http.get("/api/meetings/{meetingId}", ({ response }) => response(200).json(MEETING)),
  http.get("/api/meetings/{meetingId}/colleagues", ({ response }) => response(200).json([])),
  http.get("/api/transcripts/search", ({ response }) => response(200).json([])),
  http.get("/api/action-items", ({ response }) =>
    response(200).json({ items: [TASK], hasMore: false }),
  ),
  http.get("/api/me/note-preferences", ({ response }) =>
    response(200).json({ glossary: "", noteInstructions: "" }),
  ),
];
