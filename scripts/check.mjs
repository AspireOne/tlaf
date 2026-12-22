// Project-wide verification: regenerate derived files, then lint, typecheck and run Knip in parallel.
//
//   node scripts/check.mjs               everything
//   node scripts/check.mjs --fix         apply Oxlint's safe fixes first
//   node scripts/check.mjs --skip-lint   for the pre-commit hook, which lints staged files itself
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const bin = (name) => join(projectRoot, "node_modules", ".bin", name);
const argv = process.argv.slice(2);
const skipLint = argv.includes("--skip-lint");
const lintArgs = argv.filter((arg) => arg !== "--skip-lint");
const wantColor = Boolean(process.stdout.isTTY) && !("NO_COLOR" in process.env);
const childEnv = { ...process.env, ...(wantColor ? { FORCE_COLOR: "1" } : {}) };

// Files derived from source. Checks read them, so they are regenerated first.
const generators = [
  { name: "database tables", cmd: "pnpm", cmdArgs: ["--filter", "server", "db:generate"] },
  { name: "OpenAPI contract", cmd: "pnpm", cmdArgs: ["--filter", "server", "openapi:generate"] },
  {
    name: "API types",
    cmd: "pnpm",
    cmdArgs: ["--filter", "web", "--filter", "extension", "api:sync"],
  },
  { name: "route tree", cmd: "pnpm", cmdArgs: ["--filter", "web", "routes:generate"] },
];

// Run a task, buffering its output so parallel tasks don't interleave. `advisory` tasks
// report their findings but never fail the run.
function runTask({ name, cmd, cmdArgs, advisory = false }) {
  return new Promise((resolvePromise) => {
    const start = Date.now();
    const child = spawn(cmd, cmdArgs, { cwd: projectRoot, env: childEnv });
    // Decode at the stream so multibyte characters split across chunks stay intact.
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    let output = "";
    let settled = false;
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.once("error", (error) => {
      output += `\n${error.message}\n`;
      finish(1, null);
    });
    child.once("close", (code, signal) => finish(code ?? 1, signal));

    function finish(code, signal) {
      if (settled) return;
      settled = true;
      const seconds = ((Date.now() - start) / 1000).toFixed(1);
      const passed = code === 0;
      const status = passed ? "ok" : advisory ? "advisory" : "FAILED";
      const signalDetails = signal == null ? "" : `\nTerminated by signal: ${signal}\n`;
      process.stdout.write(
        `\n──── ${name} (${seconds}s) — ${status} ────\n${output.trim() ? `${output.trim()}\n` : ""}${signalDetails}`,
      );
      resolvePromise({ name, signal, passed, ok: passed || advisory, advisory });
    }
  });
}

function exitWithFailure(failedTasks) {
  const signaledTask = failedTasks.find((task) => task.signal != null);
  if (signaledTask != null) process.kill(process.pid, signaledTask.signal);
  else process.exitCode = 1;
}

async function runSequentially(tasks) {
  const results = [];
  for (const task of tasks) {
    const result = await runTask(task);
    results.push(result);
    if (!result.ok) break;
  }
  return results;
}

async function main() {
  const preflight = await runSequentially([
    ...generators,
    // Fixes must finish before the other checks read the source files.
    ...(!skipLint && lintArgs.includes("--fix")
      ? [{ name: "oxlint --fix", cmd: bin("oxlint"), cmdArgs: lintArgs }]
      : []),
  ]);

  const failedPreflight = preflight.filter((result) => !result.ok);
  if (failedPreflight.length > 0) {
    process.stdout.write(
      `\n✗ failed: ${failedPreflight.map((result) => result.name).join(", ")}\n`,
    );
    exitWithFailure(failedPreflight);
    return;
  }

  const tasks = [
    ...(skipLint || lintArgs.includes("--fix")
      ? []
      : [{ name: "oxlint (type-aware)", cmd: bin("oxlint"), cmdArgs: lintArgs }]),
    { name: "tsc (root)", cmd: bin("tsc"), cmdArgs: ["-p", ".", "--noEmit"] },
    { name: "tsc (server)", cmd: bin("tsc"), cmdArgs: ["-p", "server", "--noEmit"] },
    { name: "tsc (web)", cmd: bin("tsc"), cmdArgs: ["-p", "web", "--noEmit"] },
    { name: "tsc (extension)", cmd: bin("tsc"), cmdArgs: ["-p", "extension", "--noEmit"] },
    { name: "stt", cmd: "pnpm", cmdArgs: ["--filter", "stt", "check"] },
    { name: "knip", cmd: bin("knip"), cmdArgs: ["--no-exit-code"], advisory: true },
    // Blocking: tests count as entry points in normal mode, which hides production code
    // that only tests, or nothing, still use.
    { name: "knip (production)", cmd: bin("knip"), cmdArgs: ["--production"] },
  ];

  const results = [...preflight, ...(await Promise.all(tasks.map((task) => runTask(task))))];
  const failed = results.filter((result) => !result.ok);
  const advisoryFindings = results.filter((result) => result.advisory && !result.passed);

  process.stdout.write("\n════ summary ════\n");
  for (const result of results) {
    const marker = result.advisory && !result.passed ? "~" : result.ok ? "✓" : "✗";
    process.stdout.write(`  ${marker} ${result.name}\n`);
  }

  if (failed.length > 0) {
    process.stdout.write(`\n✗ failed: ${failed.map((result) => result.name).join(", ")}\n`);
    exitWithFailure(failed);
  } else if (advisoryFindings.length > 0) {
    process.stdout.write("\n✓ all blocking checks passed; advisory findings reported above\n");
  } else {
    process.stdout.write("\n✓ all checks passed\n");
  }
}

main().catch((error) => {
  process.stderr.write(
    `\n✗ check runner failed: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
