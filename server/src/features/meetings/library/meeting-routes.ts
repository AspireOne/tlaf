import { createRoute, z } from "@hono/zod-openapi";

import { TopicsSchema } from "#/features/meetings/topics.ts";
import { MEETING_STATUSES, SHARE_ACCESS } from "#/shared/db/schema.ts";
import { AppError } from "#/shared/http/errors.ts";
import {
  errorResponses,
  jsonBody,
  jsonResponse,
  noContent,
  nullable,
} from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import { deleteActionItem, listActionItems, setActionItem } from "./action-items.ts";
import { addReader, listColleagues, removeReader } from "./meeting-readers.ts";
import {
  listMeetings,
  readMeetingContent,
  readSharing,
  requireOwnMeeting,
  requireReadableMeeting,
  requireSharedMeeting,
  type MeetingRow,
} from "./meeting-store.ts";
import { createReprocessing, ReprocessSchema } from "./reprocess-meeting.ts";
import { searchTranscripts, TranscriptSearchSchema } from "./search-transcripts.ts";
import { servePlayback } from "./serve-playback.ts";

import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { Context } from "hono";
import type { Kysely } from "kysely";

const log = logger.child({ module: "meetings" });

const Ms = z.int();

const MeetingSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  status: z.enum(MEETING_STATUSES),
  startedAt: z.iso.datetime(),
  durationMs: Ms,
  hasAudio: z.boolean(),
  audioDeleted: z.boolean(),
});

const ColleagueSchema = z
  .object({
    id: z.int(),
    name: z.string(),
    email: z.string(),
    pictureUrl: z.string().nullable(),
  })
  .openapi("Colleague");

const ShareSchema = z
  .object({
    /** Who may open the link, besides the readers. */
    access: z.enum(SHARE_ACCESS),
    url: z.string(),
    /** The people the owner added. They have the meeting among theirs. */
    readers: z.array(ColleagueSchema),
  })
  .openapi("Share");

const SharingSchema = z.object({
  ownerId: z.int(),
  ownerName: z.string(),
  /** Null in somebody else's meeting: only its owner shares it and changes it. */
  share: nullable(ShareSchema),
});

const MeetingListItemSchema = MeetingSchema.extend({
  overview: z.string().nullable(),
  /** Everybody Meet showed in the call, also those who said nothing. */
  people: z.array(z.string()),
  /** Only the headings. */
  topics: z.array(z.string()),
  openActionItems: z.int(),
})
  .extend(SharingSchema.shape)
  .openapi("MeetingListItem");

const ActionItemSchema = z
  .object({
    id: z.int(),
    text: z.string(),
    assignee: z.string().nullable(),
    atMs: Ms,
    done: z.boolean(),
  })
  .openapi("ActionItem");

const SummarySchema = z
  .object({
    overview: z.string(),
    topics: TopicsSchema,
    actionItems: z.array(ActionItemSchema),
  })
  .openapi("Summary");

const MeetingActionItemSchema = ActionItemSchema.extend({
  meetingId: z.string(),
  meetingTitle: z.string().nullable(),
  meetingStartedAt: z.iso.datetime(),
}).openapi("MeetingActionItem");

const MeetingContentSchema = MeetingSchema.extend({
  summary: nullable(SummarySchema),
  transcript: z.array(
    z
      .object({ startMs: Ms, endMs: Ms, text: z.string(), speaker: z.string().nullable() })
      .openapi("TranscriptBlock"),
  ),
  transcribedMs: Ms,
  /** The recording people play back is still being made. */
  audioPending: z.boolean(),
  /** Processing goes on by itself once DeepSeek or the speech worker answers again. */
  waitsForService: z.boolean(),
}).openapi("MeetingContent");

const QuoteSchema = z
  .object({
    meetingId: z.string(),
    title: z.string().nullable(),
    startedAt: z.iso.datetime(),
    /** The owner's name, when the meeting is somebody else's. */
    sharedBy: z.string().nullable(),
    startMs: Ms,
    speaker: z.string().nullable(),
    text: z.string(),
  })
  .openapi("Quote");

const ReadableMeetingSchema = MeetingContentSchema.extend({
  ...SharingSchema.shape,
  /** The id of the model that made the transcript. Null in meetings older than the choice. */
  transcriptionModel: z.string().nullable(),
}).openapi("Meeting");

const MeetingParams = z.object({ meetingId: z.string() });
const ActionItemParams = MeetingParams.extend({
  actionItemId: z.coerce.number().int().positive(),
});
const ReaderParams = MeetingParams.extend({ userId: z.coerce.number().int().positive() });
const ShareParams = z.object({ shareToken: z.string() });

const listMeetingsRoute = createRoute({
  method: "get",
  path: "/meetings",
  operationId: "listMeetings",
  responses: {
    200: jsonResponse(
      z.array(MeetingListItemSchema),
      "Your meetings and those you were added to, newest first.",
    ),
    ...errorResponses,
  },
});

const getMeetingRoute = createRoute({
  method: "get",
  path: "/meetings/{meetingId}",
  operationId: "getMeeting",
  summary: "A meeting of yours, or one that its owner added you to.",
  request: { params: MeetingParams },
  responses: { 200: jsonResponse(ReadableMeetingSchema, "The meeting."), ...errorResponses },
});

const searchTranscriptsRoute = createRoute({
  method: "get",
  path: "/transcripts/search",
  operationId: "searchTranscripts",
  summary: "Finds what was said, ignoring case and accents.",
  request: { query: TranscriptSearchSchema },
  responses: {
    200: jsonResponse(
      z.array(QuoteSchema),
      "Quotes from the meetings you may read, newest meetings first.",
    ),
    ...errorResponses,
  },
});

const renameMeetingRoute = createRoute({
  method: "put",
  path: "/meetings/{meetingId}/title",
  operationId: "renameMeeting",
  request: {
    params: MeetingParams,
    body: jsonBody(z.object({ title: z.string().trim().min(1).max(200) })),
  },
  responses: { 204: noContent, ...errorResponses },
});

const deleteMeetingRoute = createRoute({
  method: "delete",
  path: "/meetings/{meetingId}",
  operationId: "deleteMeeting",
  request: { params: MeetingParams },
  responses: { 204: noContent, ...errorResponses },
});

const shareMeetingRoute = createRoute({
  method: "put",
  path: "/meetings/{meetingId}/share",
  operationId: "shareMeeting",
  summary: "Decides who may open the meeting's link.",
  request: {
    params: MeetingParams,
    body: jsonBody(z.object({ access: z.enum(SHARE_ACCESS) })),
  },
  responses: { 204: noContent, ...errorResponses },
});

const listColleaguesRoute = createRoute({
  method: "get",
  path: "/meetings/{meetingId}/colleagues",
  operationId: "listColleagues",
  summary: "Everybody you can add to your meeting.",
  request: { params: MeetingParams },
  responses: {
    200: jsonResponse(
      z.array(
        ColleagueSchema.extend({
          /** Somebody of that name was in the call. */
          wasInCall: z.boolean(),
        }),
      ),
      "The other accounts.",
    ),
    ...errorResponses,
  },
});

const addReaderRoute = createRoute({
  method: "put",
  path: "/meetings/{meetingId}/readers/{userId}",
  operationId: "addReader",
  summary: "Puts your meeting among somebody else's, for reading.",
  request: { params: ReaderParams },
  responses: { 204: noContent, ...errorResponses },
});

const removeReaderRoute = createRoute({
  method: "delete",
  path: "/meetings/{meetingId}/readers/{userId}",
  operationId: "removeReader",
  summary: "Takes that back. Readers can also remove themselves.",
  request: { params: ReaderParams },
  responses: { 204: noContent, ...errorResponses },
});

const reprocessMeetingRoute = createRoute({
  method: "post",
  path: "/meetings/{meetingId}/reprocess",
  operationId: "reprocessMeeting",
  request: {
    params: MeetingParams,
    body: jsonBody(ReprocessSchema),
  },
  responses: { 204: noContent, ...errorResponses },
});

const setActionItemRoute = createRoute({
  method: "put",
  path: "/meetings/{meetingId}/action-items/{actionItemId}",
  operationId: "setActionItem",
  request: {
    params: ActionItemParams,
    body: jsonBody(z.object({ done: z.boolean() })),
  },
  responses: { 204: noContent, ...errorResponses },
});

const getMeetingProgressRoute = createRoute({
  method: "get",
  path: "/meetings/{meetingId}/progress",
  operationId: "getMeetingProgress",
  summary: "How far the processing is, for the extension to ask repeatedly.",
  request: { params: MeetingParams },
  responses: {
    200: jsonResponse(
      MeetingSchema.pick({ status: true, title: true }).extend({ hasNotes: z.boolean() }),
      "How far it is.",
    ),
    ...errorResponses,
  },
});

const deleteActionItemRoute = createRoute({
  method: "delete",
  path: "/meetings/{meetingId}/action-items/{actionItemId}",
  operationId: "deleteActionItem",
  request: { params: ActionItemParams },
  responses: { 204: noContent, ...errorResponses },
});

const listActionItemsRoute = createRoute({
  method: "get",
  path: "/action-items",
  operationId: "listActionItems",
  request: { query: z.object({ done: z.enum(["true", "false"]) }) },
  responses: {
    200: jsonResponse(
      z.object({ items: z.array(MeetingActionItemSchema), hasMore: z.boolean() }),
      "Tasks from all your meetings, newest meetings first.",
    ),
    ...errorResponses,
  },
});

const getSharedMeetingRoute = createRoute({
  method: "get",
  path: "/shared/{shareToken}",
  operationId: "getSharedMeeting",
  request: { params: ShareParams },
  responses: { 200: jsonResponse(MeetingContentSchema, "The meeting."), ...errorResponses },
});

export type MeetingDependencies = {
  db: Kysely<Database>;
  audioFiles: AudioFiles;
  sessions: Sessions;
  publicUrl: string;
  now: Clock;
};

export function createMeetingRoutes(deps: MeetingDependencies) {
  const { db, audioFiles, sessions, publicUrl, now } = deps;
  const reprocessMeeting = createReprocessing(db, now);

  async function ownMeeting(c: Context, meetingId: string): Promise<MeetingRow> {
    const { id } = await sessions.requireUser(c);
    return requireOwnMeeting(db, id, meetingId);
  }

  async function sharedMeeting(c: Context, shareToken: string): Promise<MeetingRow> {
    const visitor = await sessions.findUser(c);
    return requireSharedMeeting(db, shareToken, visitor?.id ?? null);
  }

  const router = createRouter()
    .openapi(listMeetingsRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      return c.json(await listMeetings(db, publicUrl, id), 200);
    })
    .openapi(getMeetingRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      const meeting = await requireReadableMeeting(db, id, c.req.valid("param").meetingId);
      const content = await readMeetingContent(db, meeting);
      const sharing = await readSharing(db, meeting, publicUrl, id);
      return c.json(
        { ...content, ...sharing, transcriptionModel: meeting.transcriptionModel },
        200,
      );
    })
    .openapi(searchTranscriptsRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      const { quotes } = await searchTranscripts(db, id, c.req.valid("query"));
      return c.json(quotes, 200);
    })
    .openapi(renameMeetingRoute, async (c) => {
      const { id } = await ownMeeting(c, c.req.valid("param").meetingId);
      const { title } = c.req.valid("json");
      await db.updateTable("meeting").set({ title }).where("id", "=", id).execute();
      return c.body(null, 204);
    })
    .openapi(deleteMeetingRoute, async (c) => {
      const { id } = await ownMeeting(c, c.req.valid("param").meetingId);
      await db.deleteFrom("meeting").where("id", "=", id).execute();
      log.info({ meetingId: id }, "Meeting deleted");
      await audioFiles.deleteAll(id).catch((error: unknown) => {
        log.error({ err: error, meetingId: id }, "Audio stayed behind; the sweeper deletes it");
      });
      return c.body(null, 204);
    })
    .openapi(shareMeetingRoute, async (c) => {
      const { id } = await ownMeeting(c, c.req.valid("param").meetingId);
      const { access } = c.req.valid("json");
      await db.updateTable("meeting").set({ shareAccess: access }).where("id", "=", id).execute();
      log.info({ meetingId: id, access }, "Sharing changed");
      return c.body(null, 204);
    })
    .openapi(listColleaguesRoute, async (c) => {
      const { id, ownerId } = await ownMeeting(c, c.req.valid("param").meetingId);
      return c.json(await listColleagues(db, ownerId, id), 200);
    })
    .openapi(addReaderRoute, async (c) => {
      const { meetingId, userId } = c.req.valid("param");
      const { id, ownerId } = await ownMeeting(c, meetingId);
      if (userId === ownerId) throw new AppError("invalid_request", "This is your own meeting");
      await addReader(db, id, userId);
      log.info({ meetingId: id, userId }, "Reader added");
      return c.body(null, 204);
    })
    .openapi(removeReaderRoute, async (c) => {
      const { meetingId, userId } = c.req.valid("param");
      const { id } = await sessions.requireUser(c);
      if (userId !== id) await requireOwnMeeting(db, id, meetingId);
      await removeReader(db, meetingId, userId);
      log.info({ meetingId, userId, removedBy: id }, "Reader removed");
      return c.body(null, 204);
    })
    .openapi(reprocessMeetingRoute, async (c) => {
      const meeting = await ownMeeting(c, c.req.valid("param").meetingId);
      await reprocessMeeting(meeting, c.req.valid("json"));
      return c.body(null, 204);
    })
    .openapi(setActionItemRoute, async (c) => {
      const { meetingId, actionItemId } = c.req.valid("param");
      const { id } = await ownMeeting(c, meetingId);
      await setActionItem(db, id, actionItemId, c.req.valid("json").done);
      return c.body(null, 204);
    })
    .openapi(deleteActionItemRoute, async (c) => {
      const { meetingId, actionItemId } = c.req.valid("param");
      const { id } = await ownMeeting(c, meetingId);
      await deleteActionItem(db, id, actionItemId);
      return c.body(null, 204);
    })
    .openapi(listActionItemsRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      return c.json(await listActionItems(db, id, c.req.valid("query").done === "true"), 200);
    })
    .openapi(getMeetingProgressRoute, async (c) => {
      const { status, title, overview } = await ownMeeting(c, c.req.valid("param").meetingId);
      return c.json({ status, title, hasNotes: overview != null }, 200);
    })
    .openapi(getSharedMeetingRoute, async (c) => {
      const meeting = await sharedMeeting(c, c.req.valid("param").shareToken);
      return c.json(await readMeetingContent(db, meeting), 200);
    });

  // Read by <audio> elements, not by the typed API clients, so they are not in the contract.
  router.get("/meetings/:meetingId/audio", async (c) => {
    const { id } = await sessions.requireUser(c);
    const meeting = await requireReadableMeeting(db, id, c.req.param("meetingId"));
    return servePlayback(c, audioFiles, meeting);
  });
  router.get("/shared/:shareToken/audio", async (c) =>
    servePlayback(c, audioFiles, await sharedMeeting(c, c.req.param("shareToken"))),
  );
  return router;
}
