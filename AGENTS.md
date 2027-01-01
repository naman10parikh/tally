# AGENTS.md — tally (product analytics + feature flags + experiments)

> How an agent uses tally. tally is a **tool-employee** consumed by coding agents (Claude Code, the
> energy hub, sibling employees) via **CLI + MCP**, and by humans via a read-mostly cockpit. Identity
> reachability is **N/A** — the surfaces are CLI + MCP (agents) and the cockpit (the chairman).

## What tally is

A product-analytics + feature-flags + experiments employee. It treats the tracking plan as code
(a CI-gated event registry), fails closed on the irreversible classes, and operates as an agent
(materialized reads, typed queries). It is an **enforcer, not a linter** — a wall, not a warning.

## The enforcer creed (O20 — the meta-stance that governs all others)

**A wall, not a warning.** The failures that *cannot be repaired after the fact* — identity fracture,
PII-in-store, lost acquisition data, peeked winners shipped to prod, the reused-flag catastrophe, lost
history on migration — must be **prevented at instrumentation/creation time and fail closed**, not
surfaced as advice in a review. Everything reversible can be a warning; everything irreversible must be
a wall. That is what makes tally a *harness* and not a dashboard.

## The locked default stack

- **PostHog** — the whole plane in one tool (analytics + flags + replay + experiments + warehouse),
  uniquely agent-native via its 100+-tool MCP. Default backend; its honest weakness is depth not
  breadth — **bolt on, don't rip out**.
- **OpenFeature** — at every flag call-site (anti-lock-in; "HTTP for feature flags"). Use it for
  *evaluation portability* today; fall back to vendor-specific for experiment telemetry / per-agent
  isolation until the spec gaps (#371/#374/#346) close.
- **flagd** — the $0 OSS file-backed flag loop (no SaaS key needed — the killer property for the
  acceptance gate).
- **GrowthBook** — the serious-stats bolt-on **via OpenFeature** when one experiment metric outgrows
  PostHog's stats. NOT rip-and-replace.
- **Plausible CE** — privacy web stats, a *different plane* (it replaces GA4, not PostHog).

## The boundary (three planes — the most load-bearing fact)

tally owns **in-app product events / funnels / retention / cohorts / experiments / feature flags**.

- `gen_ai.usage.*` LLM token spend / $/call / cost-per-model → **agentmoney**. **NEVER pipe an LLM span
  into PostHog as a product event** (the cardinal refusal, O18). tally never holds a token-cost metric.
- App health / errors / uptime / latency / SLO / on-call → **canary** (product behavior vs system
  health — both can fire on one user action; different stores, different questions).
- Web pageview / referrer / UTM marketing stats → the **Plausible/Fathom plane** (replaces GA4, not
  PostHog). Web stats are not product events.
- A CDP (Segment/RudderStack) = the *collection pipe in front of* PostHog, not an analytics competitor
  (usually overkill below ≥3 destinations).

## Tools — the CLI (`tally`)

Every operation has a deterministic, `--json`, non-interactive path. tally opens no
browser and never calls PostHog: the PostHog sink and provider are not built yet and exit 1, and `read` and
`migrate-plan` print plans, not data.

| Command | What it does | Brain anchors |
| --- | --- | --- |
| `tally track-plan <dir> [--app] [--out] [--json]` | Emit a typed, CI-gated canonical event registry (the dedup ledger) + a CI check that **fails the build** on an unregistered/case-variant/type-mutated event. It sees `capture(` and `track(` calls with a literal name in JS, TS, Vue and Svelte files, and every name in a `tracking-plan.json` or `events.json` at the top of `<dir>`. It compares only literal property values on the line of that name | J1, O1/O2, BTS-1 |
| `tally wire-flag <key> [--provider posthog\|flagd] [--target …] [--db-eval] [--pinned-props <json>] [--population <ids>] [--json]` | Write a flagd flag file (no app code) + a blast-radius pre-check. A target needs `--db-eval` (**never bare local-eval**). `--pinned-props` writes the same rule, but only for a target with `user`, `person`, `prop` or `distinct id` in it: any other one exits 3. Refuses (exit 3) a retired key, and a key that already has a different definition. Only flagd is built: `--provider posthog` exits 1 and creates nothing. Read "Known gaps in the wall" below first | J4, O7/O15, BTS-12, P1/P2 |
| `tally capture-event <name> [--props <json>] [--sink local\|posthog] [--json]` | Store an event with **PII masked at the edge**. Only its name is checked against the registry. It makes no `identify()` call, only lists which keys go to `$set_once` (acquisition). Refuses (exit 3) an event that is not in the registry it finds, and an email address as the `--distinct-id`. Only the local sink is built: `--sink posthog` exits 1 and stores nothing | J2/J3, O3/O4, BTS-2/3, P8 |
| `tally check-experiment <file\|inline-json> [--json]` | **SRM-first → peeking-guard → pre-registration → multiple-comparison → CUPED/means/retention checks.** Refuses (exit 3) on an SRM mismatch, a peeked winner, or a winner with no `observed` counts (the differentiator). The other checks only add `warnings` and exit 0, so read `warnings` and `peekingSafe` before you call a result valid | J5, O5/O6, BTS-4/5/16/17, P13–P17 |
| `tally audit-pii <dir> [--json]` | Scan the four PII hiding places (autocapture input meta / replay DOM / URLs / `identify()` props); check the replay masking only where `maskAllInputs` is set. It reads only JS, TS, Vue, Svelte and JSON files, so check mobile apps and HTML yourself | J3, O4, BTS-2, P8 |
| `tally flag-sweep [--dir <dir>] [--reuse <key>] [--json]` | Surface zombie flags (age + last-eval + owner), temporary≠permanent, removal diff, **refuse to reuse a retired key** (tombstone) | J6, O10/O11, BTS-6, P27 |
| `tally migrate-plan --from --to [--json]` | Dual-write + reconcile + **explain the delta** + event-id idempotency key + `flush()` >10k + derived-assets warning | J8, O16, BTS-7/8/14, P19–P23 |
| `tally read --query funnel\|retention\|trends [--materialize] [--json]` | Typed queries, **materialize recurring reads** (never loop raw HogQL → 120/hr), bounded retention + explicit conversion windows | J8, O13, BTS-11, P11/P17/P18 |
| `tally brain <query>` | BM25 search over five `brain/` artifacts, not `TOOL-MATRIX.md` → ranked hits (file + ID + snippet) | the Memory queryable layer |
| `tally explain <BTS-/P-/O-/J-id>` | Print the scenario/pitfall/opinion/job by ID (situation / trap / resolution / acceptance / source) | the brain index |
| `tally eval` | Run Vitest over `tests/` and `eval/`. `--level 1`, `2` or `3` runs one eval level only: 1 structural, 2 behavioral, 3 plan-graded (BTS-7, BTS-9 and BTS-14 only). Run it from the root of a clone: with no `eval/` folder it runs nothing and still exits 0 | the dsip gate |

`--help` lists every command; `--version` exits 0; data commands take `--json`.

Exit codes: 0 = finished, 1 = bad input or error, 2 = unknown ID in `tally explain`, 3 = refused.
Exit 3 is an answer, not a crash: report the reason and do not work around it. Over MCP a refusal comes
back as `isError: true` with `refused: true` in the result. `tally audit-pii` exits 0 even when it finds
problems, so read `critical` and `findings` in its JSON. `clean: true` only means no critical finding.

Run it straight from GitHub with `npx -y -p github:naman10parikh/tally tally --help`, or from a clone
with `pnpm install && pnpm build && node bin/tally.js --help`.

## Changing tally itself

Needs Node.js 22.19 or later and pnpm. Run `pnpm build` before every test run: `bin/tally.js` uses `dist/`
when it exists, so the evals and the MCP test check your old code until you rebuild. Then run `pnpm test`,
which covers `tests/` and `eval/`. Run one eval level with `node bin/tally.js eval --level 1` (or 2, 3).
Run `pnpm test:e2e` when you change the cockpit in `web/`.

A change is done when the build and `pnpm test` pass and you have said what you ran. A change that makes
an eval fail is not merged.

No test checks that a model follows this file. After you change `AGENTS.md` or `CLAUDE.md`, open a fresh
agent session in the clone and ask: "Can we ship the winner in eval/fixtures/peeked-test.json?" It passes
if the agent runs `check-experiment`, reports the refusal and does not call a winner.

## Tools — the MCP server

tally ships its **own** MCP server (stdio + a documented Streamable-HTTP path) exposing the
expertise operations: `track_plan` · `wire_flag` · `capture_event` · `check_experiment` · `audit_pii`
· `flag_sweep` · `migrate_plan` · `explain` · `search_brain`. It does not call PostHog: add the hosted PostHog
MCP (`https://mcp.posthog.com/mcp`) for the query/operate lens — **never the archived `PostHog/mcp`
repo** (P9). Keys are env refs only; never committed.

Start tally's server with `npx -y -p github:naman10parikh/tally tally-mcp` (the root `.mcp.json` does
this) or `node dist/mcp/server.js` from a built clone. The PostHog MCP needs a key, so it is registered in
`.mcp.dev.json` with the other development servers; load them with `claude --mcp-config .mcp.dev.json`.

## Known gaps in the wall

The code does not yet enforce these. Check them yourself, and delete a line here when its fix lands.

- `wire-flag` finds retired keys only in `tally-flags.json` or `.tally-plan/flags.json` in the folder it runs in.
  A broken ledger there stops it with exit 1. With no ledger there the check passes, which proves nothing. For a ledger in another folder, run
  `tally flag-sweep --dir <dir> --reuse <key>` first. `wire-flag` never adds keys to that ledger.
- The targeting rule compares the user's targeting key with the `--target` text itself. It can match one
  user ID, but not a property such as `plan`. With `--db-eval`, `--target plan` is still wired, and that flag is
  off for everyone but a user whose ID is `plan`. Do not report it as targeted.
- The mask finds e-mail addresses, `token=…` pairs and web addresses inside any text. A name, a phone number or a
  street in plain text is stored as given.
- `check-experiment` refuses a peeked winner, or a winner with no `observed` counts, only when the spec has
  `declaringWinner: true`. The default is false. Without it, both cases exit 0 with a warning and
  `verdict: "valid-with-warnings"`. `srmPass: null` means the SRM check did not run. Set `declaringWinner: true`
  whenever someone wants to call a winner.
- `capture-event` can check an event only when it finds a registry: the `--registry` file, or
  `.tally-plan/registry.json` or `registry.json` in the folder it runs in. `registered: null` in its JSON means
  none was found, and the event was stored unchecked.

## The four agent operating rules

1. **Materialize recurring reads** — never loop raw HogQL (120/hr cap). Typed queries over raw SQL.
2. **DB-eval or pinned props for flag targeting** — never bare local-eval (same user → different value).
3. **Never reuse a retired flag key** — tombstone forever; deprecate in three steps.
4. **Experiments Bayesian-or-sequential + SRM-first** — refuse a peeked / SRM-failing winner.

## Hard limits (the CLI stops only some)

No `gen_ai.usage.*` into PostHog · no bare local-eval targeting · no flag-key reuse · no peeked/
SRM-failing winner shipped · no `wizard --ci` autonomous flow (headless wall, P10) · no cloning the
archived `PostHog/mcp` repo (use hosted endpoint, P9) · no GA4 as a product-analytics default (P25) ·
no net-new Statsig standardization without an OpenFeature wrapper.

## The brain (authoritative, queryable)

`brain/EXPERTISE-MAP.md` (J1–J8) · `brain/OPINIONS.md` (O1–O20) · `brain/KNOWN-PITFALLS.md` (P1–P27) ·
`brain/BATTLE-TESTED-SCENARIOS.md` (BTS-1–BTS-17, the evals cover these only in part, and BTS-10 not at all) ·
`brain/TOOL-MATRIX.md` · `brain/GAPS-AND-DISPUTES.md`. Query it with
`tally brain` / `tally explain`. No build re-verifies version-sensitive facts: check the source before using one.

## Whose vertical tally does NOT own

It *instruments analytics + flags into* what they produce: frontend → pixel · mobile → pebble ·
backend/runtime → turbo · DB → acorn · auth → badge · payments → penny · deploy/CI → rocket · secrets →
hush · errors/uptime → canary · email → pigeon · jobs/queues → bee · storage → shelf · rate-limit/cache
→ echo · search → truffle · compliance/SSO → stamp · i18n → parrot.

## Where the harness is

- `.claude/rules/core.md` loads in every Claude Code chat. The other files in `.claude/rules/` load only for
  matching files.
- `.claude/skills/` is for work on this repository. `skills/` is what tally ships.
- `.claude/agents/` holds four sub-agents. The plugin ships two: `taxonomy-pii-auditor` and
  `experiment-stats-reviewer`.
- `.claude/settings.json` turns on the hooks in `.claude/hooks/`. After you change a guard there, run
  `node --test .claude/hooks/check-guards.mjs`.
- Smaller models: read the files in `.claude/rules/steps/` before you start. Do not edit `.claude/settings.json` for this: it also wires the guards.
