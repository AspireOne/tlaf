import { z } from "@hono/zod-openapi";

const PointSchema = z.object({ text: z.string(), atMs: z.int() });

/** The body of a summary, stored as JSON in `meeting.topics`. */
export const TopicsSchema = z.array(
  z.object({ heading: z.string(), points: z.array(PointSchema) }).openapi("Topic"),
);

export type Topics = z.infer<typeof TopicsSchema>;
