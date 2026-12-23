import type { Browser, BrowserContext, BrowserContextOptions, LaunchOptions, Page } from "playwright";
import type { expect as playwrightExpect } from "playwright/test";
import type { RubricCriterion, TestReview } from "./rubric.js";
import type { DashboardInput, ShareOptions } from "./dashboard.js";
import type { Step } from "./yaml/steps.js";

// The pack API: what a test pack's files import from "watchwright". A pack is a folder with a
// `pack.ts` (or .js) that calls `pack({...})`, and test files that call `test(id, meta, body)`.
// See docs/plan.md, section 5.

export type BrowserName = "chromium" | "firefox" | "webkit";
export type ParamValue = string | number | boolean;
export type ParamValues = Record<string, ParamValue>;

export interface ParamDef {
  /** Default "string", or the type of `default` / the first choice. */
  type?: "string" | "number" | "boolean";
  choices?: readonly (string | number)[];
  default?: ParamValue;
  description?: string;
  /** Display names for choices, shown next to the value: `{ q9: "Qwen3.5 9B" }`. */
  labels?: Record<string, string>;
}

/**
 * What a flag means for the attempt that raises it. `robot`: the harness or the test went wrong,
 * the attempt is broken (and "redo broken" picks it up). `finding`: the site did something wrong,
 * the attempt failed. `info`: worth noting, changes nothing.
 */
export type FlagKind = "robot" | "finding" | "info";

/** Something a collector saw, stored with the attempt. */
export type CollectorRecord = Record<string, unknown>;

/** What a collector gets around each attempt (children too). */
export interface CollectorAttempt {
  readonly attemptId: string;
  readonly testId: string;
  readonly number: number;
  readonly page: Page;
  readonly context: BrowserContext;
  /** Adds a record to this attempt's `collectors/<name>.json`. */
  record(entry: CollectorRecord): void;
  /** Saves a file with this attempt, under `collectors/<collector name>/<name>`. */
  file(name: string, data: string | Buffer, contentType?: string): void;
  metric(name: string, value: number, unit?: string): void;
}

export interface Collector {
  /** File name for the collected records: `collectors/<name>.json`. */
  name: string;
  /**
   * Called with the browser context when the run starts (and again if the engine replaces a stuck
   * context). Listen to its events and call `record`; records land in the attempt that is running.
   */
  attach?(context: BrowserContext, record: (entry: CollectorRecord) => void): void | Promise<void>;
  /** Called as each attempt starts, before its body. */
  beginAttempt?(attempt: CollectorAttempt): void | Promise<void>;
  /** Called as each attempt ends, before its result is written. Errors are logged, not fatal. */
  endAttempt?(attempt: CollectorAttempt): void | Promise<void>;
}

/** A selector string (Playwright syntax) or a locator. */
export type Target = string | ReturnType<Page["locator"]>;

export interface ClickOptions {
  /** How to tell the click worked: an element that must appear, or a check that must turn true. */
  done?: Target | (() => boolean | Promise<boolean>);
  /** A spot inside the element to click instead of its middle, in pixels from its top-left corner. */
  position?: { x: number; y: number };
  timeout?: number;
}

export interface ShotOptions {
  fullPage?: boolean;
  /** Capture only this element. */
  target?: Target;
}

/**
 * The helper every test gets as `h`. Each call is a pause point: a pause request takes effect at
 * the next helper call. Packs add their own helpers with `helpers` and declaration merging:
 * `declare module "watchwright" { interface Helpers { panel(): Promise<void> } }`.
 */
export interface Helpers {
  /** The page the test runs on. */
  readonly page: Page;
  readonly context: BrowserContext;
  readonly baseURL: string | undefined;
  /** Opens a URL; relative URLs resolve against the pack's `site.baseURL`. */
  goto(url: string, options?: { waitUntil?: "load" | "domcontentloaded" | "networkidle" | "commit" }): Promise<void>;
  click(target: Target, options?: ClickOptions): Promise<void>;
  fill(target: Target, value: string): Promise<void>;
  /** `press("Enter")` on the page, or `press(target, "Enter")` on an element. */
  press(targetOrKey: Target, key?: string): Promise<void>;
  /** True when the target is visible, waiting up to `timeout` ms (default 0: check once). */
  has(target: Target, timeout?: number): Promise<boolean>;
  /** Runs `fn` as a named step: shown live, logged, and a pause point. */
  step<T>(title: string, fn: () => Promise<T>): Promise<T>;
  /** Waits until the network is quiet and the pack's `idle` check (if any) says the app is idle. */
  idle(options?: { timeout?: number; quietMs?: number }): Promise<void>;
  /** Waits `ms` milliseconds; time spent paused doesn't count. */
  wait(ms: number): Promise<void>;
  /** Saves a screenshot as an artifact. */
  shot(name: string, options?: ShotOptions): Promise<void>;
  /** Scrolls the page (or an element) top to bottom and saves one screenshot per screen. */
  scrollShots(name: string, options?: { target?: Target; max?: number }): Promise<number>;
  /** Saves text as an artifact: an element's inner text, or the given string. */
  keepText(name: string, from: Target | { text: string }): Promise<string>;
  /**
   * Saves a file with the attempt, under `files/<name>`: text, bytes, or `{ path }` to copy a file
   * on disk (a download's `download.path()`). The content type defaults from the extension. A name
   * used twice gets `-2`, `-3` before its extension. Returns the name it was saved under.
   */
  file(name: string, data: string | Uint8Array | { path: string }, contentType?: string): Promise<string>;
  log(message: string): void;
  /** A note for people reviewing the result. */
  note(message: string): void;
  /** Raises a flag the pack declared in `flags`. */
  flag(name: string, detail?: string): void;
  metric(name: string, value: number, unit?: string): void;
  /** Keeps a value for later tests (see `needs`). Kept from a test's last attempt only. */
  save(key: string, value: unknown): void;
  /** A value an earlier test saved, or undefined. */
  load<T = unknown>(key: string): T | undefined;
  /** Saves a fact about the whole run (the app's version, the model it uses), shown on the run page. */
  info(key: string, value: string | number | boolean): void;
  /**
   * A secret set on Settings > Secrets (a password, a token). Its value is masked in logs, notes,
   * kept texts, step titles and errors. Throws a step error when no secret has that name.
   */
  secret(name: string): string;
  /**
   * Saves the browser's cookies and local storage as the sign-in for the pack's site key, so runs
   * that start signed in (`site.signIn: "saved"`) skip the login. Call it at the end of a login test.
   */
  saveSignIn(): Promise<void>;
  /** Ends the attempt as skipped, with the reason. */
  skip(reason: string): never;
  /**
   * Polls `check` until it returns true. With `progress` and `stallMs`, gives up early and returns
   * "stalled" when `progress()` returns the same value for `stallMs` (a stuck spinner, a model
   * that stopped producing output). Throws a StepError after `timeout`. Paused time doesn't count.
   */
  waitUntil(check: () => boolean | Promise<boolean>, options?: WaitOptions): Promise<"done" | "stalled">;
}

export interface WaitOptions {
  /** Default 30 s. */
  timeout?: number;
  /** Poll interval in ms (default 250). */
  interval?: number;
  /** A value that changes while the app makes progress. */
  progress?: () => unknown;
  /** How long `progress` may stay the same before the wait ends as "stalled". */
  stallMs?: number;
  /** What the wait is for, used in the timeout message. */
  what?: string;
}

/**
 * Named values a pack keeps between runs, tasks and restarts (the name of a backup it took, say),
 * stored by the server. Values are JSON, up to 64 KB each. Shown on the pack's Tasks tab.
 */
export interface PackState {
  get<T = unknown>(key: string): T | undefined;
  /** Saves a value (JSON); `undefined` deletes it. */
  set(key: string, value: unknown): void;
  delete(key: string): void;
  keys(): string[];
}

/** A run, as setup, teardown, tasks and the hooks see it. */
export interface RunRef {
  id: string;
  /** The run's status: running, pausing, paused, stopped, interrupted, queued (to resume), finished, failed_to_start. */
  status: string;
}

/** How a run (re)starts: a new run, a resume (after a stop or restart) or a redo of broken attempts. */
export type RunStart = "new" | "resume" | "redo";

/** What `beforeAttempt` and `afterAttempt` hooks get. */
export interface AttemptHookContext {
  page: Page;
  h: Helpers;
  params: ParamValues;
  packDir: string;
  state: PackState;
  test: { id: string; title: string; section: string | null; tags: readonly string[] };
  attempt: number;
  attempts: number;
  last: boolean;
}

export interface SetupContext {
  page: Page;
  context: BrowserContext;
  browser: Browser;
  h: Helpers;
  params: ParamValues;
  /** The pack's folder, for files that live next to it. */
  packDir: string;
  /** Saves a fact about the whole run (the app's version, the model it uses), shown on the run page. */
  info(key: string, value: string | number | boolean): void;
  /** How this run starts: "new", or "resume" / "redo" of a run that went before. */
  start: RunStart;
  run: RunRef;
  state: PackState;
}

/** What `teardown` gets: setup's context and how the run ended. */
export interface TeardownContext extends Omit<SetupContext, "start"> {
  /** "finished" (it went through its tests), "stopped" (a person or agent stopped it; it may be resumed) or "failed" (setup failed partway). */
  status: "finished" | "stopped" | "failed";
}

/** What `afterTask` gets: setup's context and the tasks that used the site while the run was paused. */
export interface AfterTaskContext extends Omit<SetupContext, "start"> {
  /** The names of the tasks that ran during the pause, in order. */
  tasks: string[];
}

/** What a task gets. */
export interface TaskContext {
  page: Page;
  context: BrowserContext;
  browser: Browser;
  h: Helpers;
  params: ParamValues;
  packDir: string;
  state: PackState;
  /**
   * The pack's latest run that is mid-way (running, paused, stopped, interrupted, or queued to
   * resume), or null when none is. A task that puts the site back can save the run's data first.
   */
  run: RunRef | null;
  /** This task's name. */
  task: string;
}

/** A step of the pack that runs on its own: from the pack page, the CLI, an agent or a schedule. */
export interface TaskDefinition {
  title?: string;
  description?: string;
  /**
   * True when the task leaves the site as it found it (a backup, a report). A paused run then goes
   * on where it was. Otherwise (the default) the run gets `afterTask` first, and an attempt the
   * pause cut short runs again.
   */
  readOnly?: boolean;
  /** Time limit in ms (default: the pack's `run.testTimeout`, else 30 minutes). */
  timeout?: number;
  run: (ctx: TaskContext) => void | Promise<void>;
}

/** Which attempts keep a video. */
export type VideoMode = "always" | "problems" | "never";
/** A video mode, or `true` (always) and `false` (never). */
export type VideoSetting = VideoMode | boolean;

/** The mode a video setting means: `true` is always, `false` never. */
export function videoMode(v: VideoSetting): VideoMode {
  return v === true ? "always" : v === false ? "never" : v;
}

export interface PackRunOptions {
  /** Pause the run when an attempt ends broken, waiting for Retry or Skip (default true). */
  pauseOnBroken?: boolean;
  /** Minutes a broken pause waits for an answer before it skips (default 20). */
  pauseLimitMinutes?: number;
  /** Time limit per attempt in ms, unless the test sets its own (default 30 minutes). */
  testTimeout?: number;
  /** Which attempts keep a Playwright trace (default "problems": broken and failed). */
  trace?: "problems" | "always" | "never";
  /**
   * Record a video of each attempt (needs Playwright's ffmpeg): `"always"` (default, also `true`),
   * `"problems"` (keep it only when the attempt fails or breaks) or `"never"` (also `false`).
   */
  video?: VideoSetting;
  /** Record one video of the whole run, of what the live view follows (default false). */
  runVideo?: boolean;
  /**
   * Record each attempt's video of the page the live view follows (a new tab or popup the moment it
   * opens) as one video, instead of one video per page (default false). Needs Playwright's ffmpeg.
   */
  followVideo?: boolean;
  /**
   * How sharp this pack's videos are, over the server's Video quality setting: `"high"` (for videos
   * people watch: sharp text, 30 frames a second), `"full"`, `"compact"` or `"small"`.
   */
  videoQuality?: "high" | "full" | "compact" | "small";
  /**
   * At most this many frames a second in this pack's videos, over the server's Frame rate setting:
   * 60, 30, 15, 10 (any from 1 to 120), or 0 for every frame the browser sends. It only caps: the
   * browser decides how many it sends (Chromium up to about 60, Firefox fewer).
   */
  videoFps?: number;
  /** Draw click points and action titles into the live view and video (default true). */
  showActions?: boolean;
  /** Show each `h.step` title as a small corner caption in the live view and video (default false). */
  chapters?: boolean;
  /** Keep tabs and popups a test opened for the tests after it (default false: they close between tests). */
  keepTabs?: boolean;
  /** Live view and video size (default: the viewport). */
  screencastSize?: { width: number; height: number };
  /** JPEG quality of live frames, 1 to 100 (default 70). */
  frameQuality?: number;
}

export interface PackOptions {
  name: string;
  description?: string;
  /** Runs of packs with the same site key wait for each other. */
  site: {
    key: string;
    baseURL?: string;
    /** "saved": every run starts with the sign-in saved for this site key (Settings > Sign-ins). */
    signIn?: "saved";
    /** Where runs reach the site from: "server" (the default) or a runner's name (Settings > Runners). A run can choose otherwise. */
    network?: string;
  };
  browser?: {
    name?: BrowserName;
    viewport?: { width: number; height: number };
    /** Default true while the live view is the way to watch. */
    headless?: boolean;
    launch?: LaunchOptions;
    context?: BrowserContextOptions;
  };
  params?: Record<string, ParamDef>;
  flags?: Record<string, FlagKind>;
  /** Globs of test files, relative to the pack file (default "tests/**\/*.{ts,mts,js,mjs}"). */
  tests?: string | readonly string[];
  /** Runs at each start of a run, before the first test: a new run, a resume and a redo (`start` tells which). */
  setup?: (ctx: SetupContext) => void | Promise<void>;
  /**
   * Runs once when a run ends: it finished, was stopped, or setup failed partway. Not when the
   * server shuts down (that run resumes later). Use it to put the site back. An error is logged.
   */
  teardown?: (ctx: TeardownContext) => void | Promise<void>;
  /**
   * Runs when a paused run goes on after a task (not `readOnly`) used the site during the pause,
   * before the next test: put back what the run needs. If it fails, the run pauses again.
   */
  afterTask?: (ctx: AfterTaskContext) => void | Promise<void>;
  /** Steps that run on their own, as runs of the `task` kind (see the Setup, teardown and tasks guide). Keys are the task names. */
  tasks?: Record<string, TaskDefinition>;
  collectors?: readonly Collector[];
  /**
   * Runs before each attempt's body (children too). Use it for state a test needs set up or kept
   * safe, picked by the test's id or tags. An error here makes the attempt broken.
   */
  beforeAttempt?: (ctx: AttemptHookContext) => void | Promise<void>;
  /** Runs after each attempt (also when it failed or broke). An error here is logged, not fatal. */
  afterAttempt?: (ctx: AttemptHookContext & { outcome: Outcome }) => void | Promise<void>;
  /** Extra helpers merged into `h`. */
  helpers?: (h: Helpers) => Record<string, unknown>;
  /** The app's own busy check for `h.idle()`: resolve true when the app is idle. */
  idle?: (page: Page) => boolean | Promise<boolean>;
  run?: PackRunOptions;
  /** What reviewers score each attempt on (default: one 1-to-5 "overall"). */
  rubric?: readonly RubricCriterion[];
  /** What the pack's dashboard shows (see the Dashboards guide): `{ tiles }` or `{ groups }`, with `runs`, `days`, `filters`. */
  dashboard?: DashboardInput;
  /** Several dashboards, each with a `name` and an `audience` (public, viewer, user, admin), instead of `dashboard`. */
  dashboards?: DashboardInput[];
  /** What shares and the public status page leave out: `{ texts: false, metrics: false, reviews: false, outputs: [names] }`. */
  share?: ShareOptions;
}

export type RunsSpec = number | ((params: ParamValues) => number) | ({ by: string; default?: number } & Record<string, number | string | undefined>);

export interface TestMeta {
  title?: string;
  section?: string;
  /** What the test does and what a good result looks like, shown with its results and review. */
  description?: string;
  tags?: readonly string[];
  /** How many attempts: a number, a function of the params, or `{ by: "model", q9: 3, default: 1 }`. */
  runs?: RunsSpec;
  /** Tests whose saved state this test uses. Choosing this test pulls them in, and runs them first. */
  needs?: readonly string[];
  /**
   * The parent test whose body calls `child(id)` for this one, or a list of parents that may: then
   * each attempt number runs once, in whichever parent gets to it first. A child's own `runs`
   * caps it: a parent attempt past that number doesn't run it.
   */
  inside?: string | readonly string[];
  /** Time limit per attempt in ms. */
  timeout?: number;
  /** Criteria this test adds to the pack's rubric, or drops from it. */
  review?: TestReview;
}

export type Outcome = "passed" | "failed" | "broken" | "skipped" | "stopped";

export interface TestContext {
  page: Page;
  h: Helpers;
  expect: typeof playwrightExpect;
  params: ParamValues;
  /** 1-based attempt number. */
  attempt: number;
  /** How many attempts this test gets in this run. */
  attempts: number;
  /** True on the test's final attempt. */
  last: boolean;
  /** The pack's folder, for files that live next to it. */
  packDir: string;
  /** Runs a child test (one that declares `inside: <this test>`) here, as its own attempt. */
  child(id: string): Promise<Outcome>;
}

export type TestBody = (ctx: TestContext) => void | Promise<void>;

export interface TestDefinition {
  id: string;
  meta: TestMeta;
  body: TestBody;
  /** The file that declared it, relative to the pack folder. */
  file: string;
  /** For a YAML test: where it starts in its file, and its steps. */
  yaml?: { line: number; steps: readonly Step[] };
}

export interface PackDefinition {
  options: PackOptions;
}

// While a pack build is being imported, its `pack()` and `test()` calls land in this collector.
// Imports are serialised by the loader, so there is never more than one.
interface Collecting {
  pack: PackOptions | null;
  tests: TestDefinition[];
  file: string;
}
let collecting: Collecting | null = null;

export function beginCollecting(): Collecting {
  collecting = { pack: null, tests: [], file: "" };
  return collecting;
}

export function endCollecting(): void {
  collecting = null;
}

/** Marks which source file the following `test()` calls come from (inserted by the loader). */
export function __fileMarker(file: string): void {
  if (collecting) collecting.file = file;
}

const TEST_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** Declares the pack. Call once, in the pack file, and export the result as default. */
export function pack(options: PackOptions): PackDefinition {
  if (collecting) {
    if (collecting.pack) throw new Error("pack() was called twice. A pack has one pack file.");
    collecting.pack = options;
  }
  return { options };
}

/** Declares a test. */
export function test(id: string, metaOrBody: TestMeta | TestBody, maybeBody?: TestBody): void {
  const meta = typeof metaOrBody === "function" ? {} : metaOrBody;
  const body = typeof metaOrBody === "function" ? metaOrBody : maybeBody;
  if (!TEST_ID.test(id)) throw new Error(`Test id "${id}" must be letters, digits, dots, dashes or underscores (up to 64).`);
  if (typeof body !== "function") throw new Error(`Test "${id}" has no body function.`);
  if (!collecting) return; // imported outside a pack load (an editor's type check): nothing to do
  if (collecting.tests.some((t) => t.id === id)) throw new Error(`Two tests have the id "${id}".`);
  collecting.tests.push({ id, meta, body, file: collecting.file });
}

/** Thrown by `h.skip(reason)`: the attempt ends skipped. */
export class SkipTest extends Error {
  override name = "SkipTest";
}

/** Raised by helpers (and tests) when the harness can't do what it was asked: the attempt is broken, not failed. */
export class StepError extends Error {
  override name = "StepError";
}
