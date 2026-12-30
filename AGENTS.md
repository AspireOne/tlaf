# AGENTS.md

Guidance for AI agents working in this repository. What Tl;Af is and how to run it: [README](README.md). How it works and why: [architecture](docs/architecture.md).

## Commands

Run everything from the repository root. Development needs Node (see `.nvmrc`), [uv](https://docs.astral.sh/uv/) and ffmpeg, and a `.env` made from `.env.example`. Signing in needs [Google keys](docs/deployment.md#google-keys), in development too.

```bash
pnpm dev          # Extension build, then server (3300), web app (http://localhost:5300) and speech worker (8100).
pnpm test         # All Vitest projects (server, web, extension). Pass file filters while working.
pnpm check        # Regenerates derived files, then Oxlint, tsc, Ruff, ty, pytest and Knip.
pnpm check --fix  # Same, after applying Oxlint's safe fixes.
pnpm --filter extension build     # Into extension/dist ("Load unpacked") and extension/dist-firefox (about:debugging). Reload it in the browser afterwards.
```

- Use pnpm only.
- Do not run formatters yourself. The pre-commit hook formats and lints staged files, then runs `pnpm check`.
- The extension records to the server it is connected to. The web app's settings lead to its page, where you switch between development and Docker. Both are `localhost`, so they share the session cookie: signing in to one signs you out of the other.
- The extension's browser tests need Playwright's Chromium: `pnpm --filter extension exec playwright install chromium`. Selenium downloads Firefox by itself on the first run.
- Please, avoid running the full test suite whenever you don't have to. Run ONLY the tests relevant to your work, if you want to run tests.

## Layout

| Package      | What it is                                                                                                                                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings/`  | Every value worth tuning, for all packages. What belongs elsewhere: [where a setting lives](docs/architecture.md#where-a-setting-lives).                                                                        |
| `server/`    | Hono, Kysely on SQLite, pino. Node runs the TypeScript directly: erasable syntax only, `.ts` in imports.                                                                                                        |
| `stt/`       | The speech worker in Python. Keeps nothing; every request brings its audio and settings.                                                                                                                        |
| `web/`       | React 19, TanStack Router and Query, Tailwind 4, shadcn/ui on Base UI.                                                                                                                                          |
| `extension/` | Manifest V3. `page/` runs inside Meet, `content/` shows the bar, `background/` uploads, `connection/` is the page that connects it to a server, `app/` tells the web app about it. They only exchange messages. |

The packages never import each other, except `settings/`. The API contract is generated and committed: zod schemas on the server's routes → `server/openapi.json` → typed clients in `web/` and `extension/`. `pnpm check` regenerates it, and a commit fails when it changed.

## Conventions

- **Imports:** `#/*` (server, extension) and `@/*` (web) for anything outside the current directory. Oxlint enforces the boundaries: features never import each other, `shared/` never imports features.
- **Routes:** define each with `createRoute` and zod schemas. Refusals are an `AppError` with a code; the web app and the extension own the Czech text for each code.
- **Database:** migrations in `server/src/shared/db/migrations/` are frozen history. Change `schema.ts` to match; it stops compiling when it differs from the migrated database.
- **Time:** `now` is injected from `main.ts`. Stores take a `Temporal.Instant` and never read the clock.
- **Logging:** `logger.child({ module: "<name>" })` on the server, never `console`.
- **API calls in web:** always through `$api`. A successful change refetches what is on screen, so mutations need no invalidation of their own.
- **UI primitives:** add shadcn/ui components with `pnpm dlx shadcn@latest add <component>` from `web/`.
- **Look:** colors are tokens in `web/app/app.css`, which says what each one is for. Pages stand in `Page` with a `PageHeader`, content in `Card`, messages in `Notice`, a choice of a few in `SegmentedControl`. Add a variant there before styling one place by hand.
- **Words:** a _meeting_ is what people see; a _take_ is one uninterrupted recording of it; a _channel_ is one audio stream of a take; a _segment_ is a stretch of transcribed speech.
- **Language:** the interface, the transcripts and the notes are Czech. Code, comments, docs and commits are English.

## Testing

- GitHub Actions runs the checks and all tests on `main` and on pull requests.
- Co-locate tests: `foo.ts` and `foo.test.ts`. Add a case only when you can name the realistic regression it catches.
- **Server:** `createTestApp()` from `#/test/test-app.ts` runs the whole API on an in-memory database with a clock you move.
- **Web:** `renderApp(url)` from `@/test/test-utils`, with typed MSW handlers from `@/test/api-mock-server`.
- **Extension:** `e2e/` loads the built extension into Chromium on `fake-meet.html`. Only what Firefox does its own way is tested again there, in `firefox-*.test.ts`. It shows that our side works, not that Meet still behaves like the fake; [Google Meet](docs/google-meet.md) tells how to check that.

## Releasing the extension

Pushing an `extension-v*` tag [releases the extension](docs/releasing-the-extension.md) to everybody who has it, and that cannot be taken back. Pushing to `main` does not release it; it only deploys the server.

- **Never push such a tag, or run the release workflow again, unless the user asks for that release.** Finishing a change to the extension is not a request to release it. Say that it is waiting instead.
- **One version at a time in Chrome.** Release to both browsers unless the user names one; a tag ending in `-firefox` or `-chrome` goes to that one only. Collect changes into one release. Google reviews each version for days and takes no other meanwhile, so before a release that includes Chrome, check that the last one is through.
- Raise `extension.version` only as part of a release.

## Private data

Never commit recordings, transcripts or databases of real meetings. Keep them in `samples/`, `artifacts/` or `data/`, which Git ignores.
