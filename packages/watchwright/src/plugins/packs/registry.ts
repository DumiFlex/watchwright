import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { serviceKey } from "../../core/services.js";
import type { EventLog } from "../../events/log.js";
import { videoMode, type FlagKind, type ParamDef, type TestDefinition, type VideoMode } from "./api.js";
import { currentStamp, findPackFile, loadPack, PACK_FILES, packChanged, PackLoadError, type LoadedPack } from "./loader.js";
import { checkTests, paramType, parentsOf } from "./order.js";
import { rubricFor, type Criterion, type RubricCriterion } from "./rubric.js";
import { DEFAULT_NAME, readDashboards, readShare, type Dashboard, type ShareOptions } from "./dashboard.js";

const withName = (d: Dashboard): Dashboard => ({ ...d, name: d.name ?? DEFAULT_NAME, audience: d.audience ?? "viewer" });

export interface PackTestSummary {
  id: string;
  title: string;
  section: string | null;
  tags: string[];
  needs: string[];
  /** The tests this one may run inside (empty for a top-level test). */
  inside: string[];
  description: string | null;
  /** A number, `{ by, …counts }`, or "computed" when the pack gives a function. */
  runs: number | Record<string, unknown> | "computed";
  timeout: number | null;
  file: string;
  /** For a YAML test, the line it starts on in its file; null for a code test. */
  line: number | null;
  /** The criteria reviewers score this test's attempts on. */
  rubric: Criterion[];
}

export interface PackSummary {
  id: string;
  /** The pack file. */
  path: string;
  /** The pack's folder. */
  dir: string;
  /** True when the pack file is gone (the folder moved or was deleted); `packs.move` points the pack at its new place. */
  missing: boolean;
  name: string;
  description: string | null;
  siteKey: string | null;
  baseURL: string | null;
  browser: string;
  status: "ok" | "error";
  error: string | null;
  problems: string[];
  loadedAt: string | null;
  addedAt: string;
  params: Record<string, ParamDef & { type: "string" | "number" | "boolean" }>;
  flags: Record<string, FlagKind>;
  /** The pack's run settings with defaults filled in; a run can override each. */
  run: PackRunDefaults;
  /** The pack's review criteria (tests may add or drop some; see each test's `rubric`). */
  rubric: Criterion[];
  /** The pack's own first dashboard (its `dashboard:` block, or the first of `dashboards:`), checked; null when it has none. */
  dashboard: Dashboard | null;
  /** The pack's own dashboards (`dashboard:` or `dashboards:`), checked; empty when it has none. */
  dashboards: Dashboard[];
  /** The pack's `share:` block; null when it has none. */
  share: ShareOptions | null;
  tests: PackTestSummary[];
  /** The pack's tasks: steps that run on their own, as runs of the `task` kind. */
  tasks: PackTaskSummary[];
  /** Which run hooks the pack has. */
  hooks: { setup: boolean; teardown: boolean; afterTask: boolean };
}

export interface PackTaskSummary {
  /** The task's name: what `runs.start` takes in `tests` with `kind: "task"`. */
  id: string;
  title: string;
  description: string | null;
  readOnly: boolean;
}

export interface PackRunDefaults {
  pauseOnBroken: boolean;
  pauseLimitMinutes: number;
  trace: "problems" | "always" | "never";
  video: VideoMode;
  runVideo: boolean;
  /** Each attempt records one video of the page the live view follows (`run.followVideo`). */
  followVideo: boolean;
  /** The pack's own video quality (`run.videoQuality`), or null for the server's setting. */
  videoQuality: "high" | "full" | "compact" | "small" | null;
  /** The pack's own frame-rate cap (`run.videoFps`), or null for the server's setting. */
  videoFps: number | null;
  /** Runs start with the site's saved sign-in (`site.signIn: "saved"`). */
  signIn: boolean;
  /** Where runs reach the site from (`site.network`): "server" or a runner's name. */
  network: string;
}

const RUN_DEFAULTS: PackRunDefaults = { pauseOnBroken: true, pauseLimitMinutes: 20, trace: "problems", video: "always", runVideo: false, followVideo: false, videoQuality: null, videoFps: null, signIn: false, network: "server" };

interface Row {
  id: string;
  path: string;
  name: string;
  site_key: string | null;
  status: "ok" | "error";
  error: string | null;
  problems: string;
  summary: string;
  loaded_at: string | null;
  added_at: string;
}

export const PACKS_MIGRATION_SQL = `
  CREATE TABLE packs (
    id        TEXT PRIMARY KEY,
    path      TEXT NOT NULL UNIQUE,
    name      TEXT NOT NULL,
    site_key  TEXT,
    status    TEXT NOT NULL,
    error     TEXT,
    problems  TEXT NOT NULL DEFAULT '[]',
    summary   TEXT NOT NULL DEFAULT '{}',
    loaded_at TEXT,
    added_at  TEXT NOT NULL
  );
`;

function testSummary(t: TestDefinition, rubric: readonly RubricCriterion[] | undefined): PackTestSummary {
  const r = t.meta.runs;
  return {
    id: t.id,
    title: t.meta.title ?? t.id,
    section: t.meta.section ?? null,
    tags: [...(t.meta.tags ?? [])],
    needs: [...(t.meta.needs ?? [])],
    inside: parentsOf(t),
    description: t.meta.description ?? null,
    runs: r === undefined ? 1 : typeof r === "function" ? "computed" : typeof r === "number" ? r : { ...r },
    timeout: t.meta.timeout ?? null,
    file: t.file,
    line: t.yaml?.line ?? null,
    rubric: rubricFor(rubric, t.meta.review),
  };
}

/**
 * What other plugins tell the registry about packs, without the registry reading their tables
 * (the runs plugin registers one: runs keep the id and pack file of the pack they ran).
 */
export interface PackLinks {
  /** The id a pack with this pack file had before it was removed (what its runs still carry), or null. */
  pastId?(packFile: string): string | null;
  /** Why the pack's files must not change now (a run of it is going on), or null. */
  busy?(packId: string): string | null;
}

/** Knows every pack added to this server, keeps the newest good build of each, and rebuilds on change. */
export class PackRegistry {
  private readonly loaded = new Map<string, LoadedPack>();
  private readonly loading = new Map<string, Promise<LoadedPack>>();
  private readonly links: PackLinks[] = [];
  /** For packs that have never loaded: the stamp of their folder at the failed build (see `check`). */
  private readonly failedAt = new Map<string, string>();

  constructor(
    private readonly db: Database.Database,
    private readonly events: EventLog,
    private readonly cacheRoot: string,
  ) {}

  list(): PackSummary[] {
    return (this.db.prepare("SELECT * FROM packs ORDER BY added_at, id").all() as Row[]).map((r) => this.summary(r));
  }

  get(id: string): PackSummary | null {
    const row = this.db.prepare("SELECT * FROM packs WHERE id = ?").get(id) as Row | undefined;
    return row ? this.summary(row) : null;
  }

  /** Plugins call this in setup to tell the registry what they know about packs (see `PackLinks`). */
  link(links: PackLinks): void {
    this.links.push(links);
  }

  /** Why the pack's files must not change now, or null. */
  busy(id: string): string | null {
    for (const l of this.links) {
      const why = l.busy?.(id);
      if (why) return why;
    }
    return null;
  }

  /** The packs whose folders are `dir` or inside it. */
  within(dir: string): PackSummary[] {
    const rel = (d: string) => path.relative(dir, d);
    return this.list().filter((p) => rel(p.dir) === "" || (!rel(p.dir).startsWith("..") && !path.isAbsolute(rel(p.dir))));
  }

  /**
   * Adds a pack by folder or pack file path and loads it. Adding a path twice returns the existing
   * pack. A pack added again after it was removed gets its old id back, so its runs, schedules
   * and dashboard belong to it again.
   */
  async add(input: string): Promise<PackSummary> {
    const { dir, packFile } = findPackFile(input);
    const full = path.join(dir, packFile);
    const existing = this.db.prepare("SELECT id FROM packs WHERE path = ?").get(full) as { id: string } | undefined;
    if (existing) return this.get(existing.id)!;
    const past = this.pastId(full, dir);
    const id = past ?? randomBytes(4).toString("hex");
    this.db
      .prepare("INSERT INTO packs (id, path, name, status, added_at) VALUES (?, ?, ?, 'error', ?)")
      .run(id, full, path.basename(dir), new Date().toISOString());
    this.events.append("pack.added", past ? { packId: id, path: full, again: true } : { packId: id, path: full });
    await this.reload(id).catch(() => undefined); // a pack that doesn't load is still added, with its error shown
    return this.get(id)!;
  }

  /** The id a removed pack had at this pack file (or another pack file in its folder), when no pack uses it now. */
  private pastId(full: string, dir: string): string | null {
    const free = (id: string | null | undefined): id is string => !!id && /^[0-9a-f]{8}$/.test(id) && !this.db.prepare("SELECT 1 FROM packs WHERE id = ?").get(id);
    for (const file of [full, ...PACK_FILES.map((f) => path.join(dir, f)).filter((f) => f !== full)]) {
      for (const l of this.links) {
        const id = l.pastId?.(file);
        if (free(id)) return id;
      }
    }
    return null;
  }

  /** Points a pack at a new folder (it moved), keeping its id and runs, and loads it from there. */
  async move(id: string, input: string): Promise<PackSummary> {
    if (!this.get(id)) throw new PackLoadError(`No pack with id ${id}.`);
    const { dir, packFile } = findPackFile(input);
    const full = path.join(dir, packFile);
    const other = this.db.prepare("SELECT id, name FROM packs WHERE path = ? AND id <> ?").get(full, id) as { id: string; name: string } | undefined;
    if (other) throw new PackLoadError(`${full} is already added as the pack "${other.name}".`);
    this.loaded.delete(id);
    this.db.prepare("UPDATE packs SET path = ? WHERE id = ?").run(full, id);
    this.events.append("pack.moved", { packId: id, path: full });
    await this.reload(id).catch(() => undefined);
    return this.get(id)!;
  }

  /** The pack whose folder is `dir`, if any. */
  byDir(dir: string): PackSummary | null {
    return this.list().find((p) => p.dir === dir) ?? null;
  }

  remove(id: string): boolean {
    this.loaded.delete(id);
    const info = this.db.prepare("DELETE FROM packs WHERE id = ?").run(id);
    if (info.changes > 0) this.events.append("pack.removed", { packId: id });
    return info.changes > 0;
  }

  /** Builds the pack now. On failure the previous good build stays in use, and the error is recorded. */
  async reload(id: string, by?: "files"): Promise<LoadedPack> {
    const row = this.db.prepare("SELECT * FROM packs WHERE id = ?").get(id) as Row | undefined;
    if (!row) throw new PackLoadError(`No pack with id ${id}.`);
    const pending = this.loading.get(id);
    if (pending) return pending;
    const job = (async () => {
      try {
        const pack = await loadPack(row.path, path.join(this.cacheRoot, id));
        const problems = checkTests(pack.tests, pack.options.rubric);
        this.store(id, pack, problems);
        this.loaded.set(id, pack);
        this.failedAt.delete(id);
        this.events.append("pack.loaded", { packId: id, tests: pack.tests.length, problems, ...(by ? { by } : {}) });
        return pack;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const problems = err instanceof PackLoadError ? err.problems : [];
        this.db.prepare("UPDATE packs SET status = 'error', error = ?, problems = ? WHERE id = ?").run(message.split("\n")[0], JSON.stringify(problems), id);
        if (!this.loaded.has(id)) this.failedAt.set(id, folderStamp(path.dirname(row.path)));
        this.events.append("pack.reload_failed", { packId: id, message: message.split("\n")[0], problems, ...(by ? { by } : {}) });
        throw err;
      } finally {
        this.loading.delete(id);
      }
    })();
    this.loading.set(id, job);
    return job;
  }

  /** The current good build if there is one, without building. */
  build(id: string): LoadedPack | undefined {
    return this.loaded.get(id);
  }

  /** The current good build, loading it first if needed. Throws when the pack has never loaded. */
  async current(id: string): Promise<LoadedPack> {
    return this.loaded.get(id) ?? this.reload(id);
  }

  /**
   * Before each attempt: rebuild when a source file changed. A build that fails keeps the old code
   * (and logs why), so a typo saved mid-run doesn't stop the run. `held` is the build the caller
   * runs now: when something else rebuilt the pack since (a save in the editor), that newer build
   * counts as reloaded too.
   */
  async refresh(id: string, held?: LoadedPack): Promise<{ pack: LoadedPack; reloaded: boolean; error?: string }> {
    const old = await this.current(id);
    if (!packChanged(old)) return { pack: old, reloaded: held !== undefined && !sameBuild(held, old) };
    try {
      return { pack: await this.reload(id), reloaded: true };
    } catch (err) {
      // Remember the broken stamp so the same broken save isn't rebuilt before every attempt.
      const latest = this.loaded.get(id) ?? old;
      this.loaded.set(id, { ...latest, stamp: currentStamp(latest) });
      return { pack: latest, reloaded: false, error: err instanceof Error ? err.message.split("\n")[0]! : String(err) };
    }
  }

  /**
   * Builds the pack again when its files changed since the last build, good or failed: what the
   * packs plugin's timer calls. A pack with a good build compares the files that build read; a pack
   * that has never loaded compares its folder. A failed build isn't tried again until the files
   * change again. Packs whose folder is gone, or that are being built now, are left alone.
   */
  async check(id: string): Promise<"unchanged" | "reloaded" | "failed"> {
    const row = this.db.prepare("SELECT path FROM packs WHERE id = ?").get(id) as { path: string } | undefined;
    if (!row || this.loading.has(id) || !existsSync(row.path)) return "unchanged";
    const build = this.loaded.get(id);
    if (build) {
      if (!packChanged(build)) return "unchanged";
      try {
        await this.reload(id, "files");
        return "reloaded";
      } catch {
        // Remember the broken stamp so the same broken save isn't built again every check.
        const latest = this.loaded.get(id) ?? build;
        this.loaded.set(id, { ...latest, stamp: currentStamp(latest) });
        return "failed";
      }
    }
    const before = this.failedAt.get(id);
    if (before !== undefined && before === folderStamp(path.dirname(row.path))) return "unchanged";
    return this.reload(id, "files").then(
      () => "reloaded" as const,
      () => "failed" as const,
    );
  }

  /** True when the pack's files changed since its current build (no rebuild). */
  changed(id: string): boolean {
    const p = this.loaded.get(id);
    return p ? packChanged(p) : false;
  }

  private store(id: string, pack: LoadedPack, problems: string[]): void {
    const o = pack.options;
    const summary = {
      description: o.description ?? null,
      baseURL: o.site.baseURL ?? null,
      browser: o.browser?.name ?? "chromium",
      params: Object.fromEntries(Object.entries(o.params ?? {}).map(([k, d]) => [k, { ...d, type: paramType(d) }])),
      flags: { ...(o.flags ?? {}) },
      run: {
        pauseOnBroken: o.run?.pauseOnBroken ?? RUN_DEFAULTS.pauseOnBroken,
        pauseLimitMinutes: o.run?.pauseLimitMinutes ?? RUN_DEFAULTS.pauseLimitMinutes,
        trace: o.run?.trace ?? RUN_DEFAULTS.trace,
        video: videoMode(o.run?.video ?? RUN_DEFAULTS.video),
        runVideo: o.run?.runVideo ?? RUN_DEFAULTS.runVideo,
        followVideo: o.run?.followVideo ?? RUN_DEFAULTS.followVideo,
        videoQuality: o.run?.videoQuality ?? RUN_DEFAULTS.videoQuality,
        videoFps: o.run?.videoFps ?? RUN_DEFAULTS.videoFps,
        signIn: o.site.signIn === "saved",
        network: o.site.network ?? RUN_DEFAULTS.network,
      },
      rubric: rubricFor(o.rubric, undefined),
      dashboard: readDashboards(o.dashboard, o.dashboards, [])[0] ?? null,
      dashboards: readDashboards(o.dashboard, o.dashboards, []),
      share: readShare(o.share, []),
      tests: pack.tests.map((t) => testSummary(t, o.rubric)),
      tasks: Object.entries(o.tasks ?? {}).map(([id, t]) => ({ id, title: t.title ?? id, description: t.description ?? null, readOnly: t.readOnly === true })),
      hooks: { setup: !!o.setup, teardown: !!o.teardown, afterTask: !!o.afterTask },
    };
    this.db
      .prepare("UPDATE packs SET name = ?, site_key = ?, status = ?, error = ?, problems = ?, summary = ?, loaded_at = ? WHERE id = ?")
      .run(o.name, o.site.key, problems.length > 0 ? "error" : "ok", problems.length > 0 ? "The pack's tests don't fit together." : null, JSON.stringify(problems), JSON.stringify(summary), pack.builtAt, id);
  }

  private summary(r: Row): PackSummary {
    const s = JSON.parse(r.summary) as Partial<PackSummary>;
    return {
      id: r.id,
      path: r.path,
      dir: path.dirname(r.path),
      missing: !existsSync(r.path),
      name: r.name,
      description: s.description ?? null,
      siteKey: r.site_key,
      baseURL: s.baseURL ?? null,
      browser: s.browser ?? "chromium",
      status: r.status,
      error: r.error,
      problems: JSON.parse(r.problems) as string[],
      loadedAt: r.loaded_at,
      addedAt: r.added_at,
      params: s.params ?? {},
      flags: s.flags ?? {},
      run: { ...RUN_DEFAULTS, ...s.run },
      rubric: s.rubric ?? rubricFor(undefined, undefined),
      // Summaries kept before named dashboards have only `dashboard`, without a name or audience.
      dashboards: (s.dashboards ?? (s.dashboard ? [s.dashboard] : [])).map(withName),
      dashboard: s.dashboard ? withName(s.dashboard) : null,
      share: s.share ?? null,
      tests: (s.tests ?? []).map((t) => ({ ...t, line: t.line ?? null, rubric: t.rubric ?? rubricFor(undefined, undefined) })),
      tasks: s.tasks ?? [],
      hooks: s.hooks ?? { setup: false, teardown: false, afterTask: false },
    };
  }
}

export interface FoundPack {
  dir: string;
  packFile: string;
  /** The id of the pack when it is already added. */
  packId: string | null;
}

// Folders a pack never lives in, skipped by `discover` (hidden folders are skipped too).
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "out", "coverage", "target", "vendor", "__pycache__", "venv"]);
export const DISCOVER_MAX_DIRS = 5000;

/**
 * Finds pack files under `root`, `depth` levels down. A pack folder isn't searched further (its
 * tests aren't packs). Stops after DISCOVER_MAX_DIRS folders so a scan of a whole drive ends.
 */
export function discoverPacks(root: string, depth: number, known: (dir: string) => string | null): { found: FoundPack[]; truncated: boolean } {
  const found: FoundPack[] = [];
  let seen = 0;
  let truncated = false;
  // `inPack`: the folder is a pack's direct subfolder. A pack can hold packs that share its files
  // (bench/ with bench/smoke/), so its direct subfolders are looked at, but nothing deeper: a pack's
  // tests and fixtures may hold pack files that aren't packs of their own.
  const walk = (dir: string, level: number, inPack = false) => {
    if (seen >= DISCOVER_MAX_DIRS) return void (truncated = true);
    seen++;
    const packFile = PACK_FILES.find((f) => existsSync(path.join(dir, f)));
    if (packFile) found.push({ dir, packFile, packId: known(dir) });
    if (inPack || level >= depth) return;
    let names: string[];
    try {
      names = readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith(".") && !d.name.startsWith("$") && !SKIP_DIRS.has(d.name))
        .map((d) => d.name)
        .sort((a, b) => a.localeCompare(b));
    } catch {
      return; // unreadable folders are skipped
    }
    for (const n of names) walk(path.join(dir, n), level + 1, packFile !== undefined);
  };
  walk(root, 0);
  return { found, truncated };
}

export const FOLDER_STAMP_MAX_FILES = 2000;

/**
 * Every file's size and time in a pack's folder (skipping node_modules, hidden and build folders,
 * at most FOLDER_STAMP_MAX_FILES files): how a pack that never loaded notices it was fixed.
 */
export function folderStamp(dir: string): string {
  const parts: string[] = [];
  const walk = (d: string, rel: string) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (parts.length >= FOLDER_STAMP_MAX_FILES) return;
      if (e.name.startsWith(".") || SKIP_DIRS.has(e.name)) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (e.isFile()) {
        try {
          const s = statSync(path.join(d, e.name));
          parts.push(`${r}:${s.size}:${Math.round(s.mtimeMs)}`);
        } catch {
          parts.push(`${r}:gone`);
        }
      }
    }
  };
  walk(dir, "");
  return parts.join("|");
}

export const PACKS = serviceKey<PackRegistry>("packs.registry");

/** The same build (a failed rebuild copies the build with a new stamp, which is still the same code). */
function sameBuild(a: LoadedPack, b: LoadedPack): boolean {
  return a.buildFile === b.buildFile && a.builtAt === b.builtAt;
}
