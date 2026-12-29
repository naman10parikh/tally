/**
 * tally wire-flag — THE acceptance test (leg 2). J4 · O7/O15 · BTS-12 · P1/P2.
 *
 * Create + wire a flag through OpenFeature (vendor behind a provider; flagd
 * file-backed is the $0 default). For `distinct_id`/prop targeting use DB-eval OR
 * pin the FULL property set — NEVER bare local-eval (the #1 PostHog footgun). Run
 * a blast-radius pre-check + a dry-run eval before any rollout, and REFUSE a
 * bare-local-eval target (tally is an enforcer, not a linter — O20).
 *
 * No `any`, named exports only. < 400 lines.
 */

import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import chalk from "chalk";
import {
  classifyEvalPath,
  buildFlagdFlag,
  blastRadius,
  dryRunEval,
  type FlagdSource,
  type EvalPath,
} from "../flags/openfeature-adapter.js";
import { parsePropsArg, refuse, emit, fail } from "./output.js";
import { freshKey, loadLedger } from "./flag-sweep.js";
import { startRun } from "../observability/run-logger.js";

/** Options for `tally wire-flag`. */
export interface WireFlagOptions {
  provider: "posthog" | "flagd";
  target?: string;
  /** Pin the FULL property set for a person-property target (avoids local-eval footgun). */
  pinnedProps?: string;
  /** Use DB-backed eval (the other correct path). */
  dbEval?: boolean;
  /** flagd source file to write/update (default: flags/flags.json). */
  out?: string;
  /** Sample population for the blast-radius pre-check. */
  population?: string;
  json: boolean;
}

const FLAG_KEY = /^[a-z][a-z0-9_]*$/;

/**
 * Load an existing flagd source, or start a fresh one when there is no file.
 * Returns null for a file that is not a flagd source, so it is never overwritten.
 */
function loadFlagdSource(path: string): FlagdSource | null {
  if (!existsSync(path)) return { flags: {} };
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (parsed && typeof parsed === "object" && "flags" in parsed && parsed.flags && typeof parsed.flags === "object" && !Array.isArray(parsed.flags)) {
      return parsed as FlagdSource;
    }
  } catch {
    // not JSON: fall through to null
  }
  return null;
}

function atomicWrite(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, content, "utf8");
  renameSync(tmp, path);
}

/** Run `tally wire-flag <key>`. */
export async function runWireFlag(key: string, opts: WireFlagOptions): Promise<void> {
  const run = startRun("wire-flag");

  if (!FLAG_KEY.test(key)) {
    run.finish("error", "bad flag key");
    fail(opts.json, `flag key "${key}" must be lower snake_case starting with a letter`);
  }

  // Only the flagd provider is built. Fail before anything runs, so no other provider is ever
  // reported as "wired" while nothing was created.
  if (opts.provider !== "flagd") {
    run.finish("error", `provider "${opts.provider}" not built`);
    fail(
      opts.json,
      opts.provider === "posthog"
        ? "the PostHog provider is not built yet, so no flag was created. Use --provider flagd (the default)."
        : `unknown provider "${String(opts.provider)}". Use --provider flagd (the default).`,
    );
  }

  // A retired key is never reused (O11/P27). The ledger is the one flag-sweep reads.
  run.tool("reuse.check");
  // A broken ledger hides its tombstones, so stop instead of checking an empty one.
  const ledger = loadLedger(process.cwd(), (path, why) => {
    run.finish("error", "unreadable flag ledger");
    return fail(opts.json, `"${path}" is not a valid flag ledger${why}, so the key could not be checked and no flag was created. Fix it and run again.`);
  });
  const outPath = resolve(opts.out ?? join(process.cwd(), "flags", "flags.json"));
  if (ledger.tombstones.includes(key)) {
    const inUse = Object.keys(loadFlagdSource(outPath)?.flags ?? {});
    run.tool("refuse.key-reuse", false);
    run.finish("refused", "flag key reuse");
    refuse(
      opts.json,
      `flag key "${key}" is tombstoned and must NEVER be reused (P27). Mint a fresh key.`,
      { key, tombstoned: key, freshKeySuggestion: freshKey(key, ledger, inUse) },
    );
  }

  const pinnedProps = parsePropsArg(opts.json, opts.pinnedProps);
  const evalPath: EvalPath = classifyEvalPath({
    target: opts.target,
    dbEval: opts.dbEval,
    pinnedProps,
  });

  run.tool("classify-eval-path");

  // THE refusal (BTS-12 / P1 / P2): a bare local-eval target is correctness-
  // unsafe — local eval doesn't see the server's full person profile, so the
  // same user gets different flag values by path. Fail closed.
  if (evalPath === "bare-local-eval") {
    run.tool("refuse.bare-local-eval", false);
    run.finish("refused", "bare local-eval target");
    refuse(
      opts.json,
      `targeting "${opts.target}" by distinct_id/person-property via bare local-eval is unsafe (BTS-12/P1) — pass --db-eval OR pin the full property set with --pinned-props '{...}'`,
      { key, target: opts.target, evalPath, fix: ["--db-eval", "--pinned-props '{...}'"] },
    );
  }

  // On the static path the flag holds no rule, so a target would be dropped without a word.
  if (opts.target && evalPath === "static") {
    run.tool("refuse.target-not-held", false);
    run.finish("refused", "target not held");
    refuse(
      opts.json,
      `the flag cannot hold the target "${opts.target}", so it would be off for everyone. tally can target one user ID: pass --target <user id> --db-eval, or leave --target out for a flag that is off until you ramp it.`,
      { key, target: opts.target, evalPath },
    );
  }

  // Build the flagd flag + the blast-radius pre-check BEFORE any rollout.
  const flag = buildFlagdFlag(key, evalPath, opts.target);
  const population = opts.population
    ? opts.population.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  run.tool("blast-radius.precheck");
  const radius = blastRadius({ evalPath, population, target: opts.target });

  // Dry-run eval the flag in-process via OpenFeature for the targeting context —
  // proves the wiring resolves to the expected value before any real rollout.
  run.tool("dry-run.eval");
  let dryRun = false;
  try {
    dryRun = await dryRunEval(key, flag, opts.target);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    run.finish("error", `dry-run failed: ${msg}`);
    fail(opts.json, `dry-run evaluation failed: ${msg}`);
  }

  // Write the flagd file-backed flag (the $0, no-SaaS-key path). An existing flag is never
  // overwritten: the same definition is a no-op, a different one is refused.
  run.tool("flagd.write");
  const source = loadFlagdSource(outPath);
  if (!source) {
    run.finish("error", "unreadable flagd file");
    fail(opts.json, `"${outPath}" is not a valid flagd file, so it was left as it is. Fix it or pass another --out.`);
  }
  if (!Object.hasOwn(source.flags, key)) {
    source.flags[key] = flag;
    atomicWrite(outPath, JSON.stringify(source, null, 2) + "\n");
  } else if (!isDeepStrictEqual(source.flags[key], flag)) {
    run.tool("refuse.key-in-use", false);
    run.finish("refused", "key in use");
    refuse(
      opts.json,
      `flag key "${key}" already exists in ${outPath} with a different definition. Pick a unique key, or change that flag in the file yourself.`,
      { key, inUse: key, flagFile: outPath },
    );
  }

  run.finish("ok");

  const result = {
    wired: true,
    key,
    provider: opts.provider,
    evalPath, // "db" | "pinned-props" | "static" — NEVER "bare-local-eval" (refused above)
    blastRadius: radius,
    dryRun,
    flagFile: opts.provider === "flagd" ? outPath : null,
    callSite: "openfeature", // vendor behind a provider (O15)
    trace: run.trace,
  };

  if (opts.json) {
    emit(true, result, "");
    return;
  }
  process.stdout.write(chalk.bold(`tally wire-flag · ${key}\n`));
  process.stdout.write(`  call site:    OpenFeature ${chalk.dim(`(provider: ${opts.provider})`)}\n`);
  process.stdout.write(`  eval path:    ${chalk.green(evalPath)} ${chalk.dim("(never bare local-eval — BTS-12)")}\n`);
  process.stdout.write(`  blast radius: ${chalk.cyan(String(radius))} ${chalk.dim("(pre-checked before rollout)")}\n`);
  process.stdout.write(`  dry-run:      resolves to ${chalk.cyan(String(dryRun))}\n`);
  if (result.flagFile) process.stdout.write(`  flagd file:   ${chalk.cyan(result.flagFile)}\n`);
}
