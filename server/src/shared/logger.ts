import { pino } from "pino";

/**
 * The shared server logger. Modules create a child with their own context:
 * `const log = logger.child({ module: "job-runner" })`. Output is JSON lines on stdout;
 * `pnpm dev` pipes it through pino-pretty.
 */
export const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info" });
