import type Database from "better-sqlite3";
import { ActionError, defineAction } from "../../actions/registry.js";
import { allows, type CallUser } from "../../core/access.js";
import { definePlugin } from "../../core/plugin.js";
import { serviceKey, type Services } from "../../core/services.js";
import { AUDIENCES, DEFAULT_DASHBOARD, MAX_DASHBOARDS, MAX_RUNS, nameProblem, readDashboard, sameName, type Audience, type Dashboard } from "../packs/dashboard.js";
import { PACKS, type PackSummary } from "../packs/registry.js";
import { REVIEWS } from "../reviews/plugin.js";
import { JOB_KINDS, RUNS_REPO } from "../runs/plugin.js";
import { dashboardData, dashboardNames, type DashboardQuery, type DashboardResult } from "./data.js";

// Dashboards (docs/plans/dashboards.md, docs/plans/audience-dashboards.md): what a pack's page
// shows at the top, made of tiles. A pack has one or more, each with a name and an audience (who
// may see it). The pack's `dashboard:` or `dashboards:` block says what it wants; people change
// them on the page and make new ones there, kept here until someone resets or deletes them.

export const DASHBOARDS_SQL = `
  CREATE TABLE dashboards (
    pack_id    TEXT PRIMARY KEY,
    spec       TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

/**
 * Named dashboards (docs/plans/audience-dashboards.md): a row is a change to the pack's dashboard
 * of that name (`change`) or a dashboard made on the page (`made`). Before, a pack had one
 * dashboard, so each old row is a change to the one called "Dashboard".
 */
export const DASHBOARDS_NAMED_SQL = `
  CREATE TABLE dashboards_named (
    pack_id    TEXT NOT NULL,
    name       TEXT NOT NULL COLLATE NOCASE,
    origin     TEXT NOT NULL CHECK (origin IN ('change', 'made')),
    audience   TEXT,
    spec       TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (pack_id, name)
  );
  INSERT INTO dashboards_named (pack_id, name, origin, audience, spec, created_at, updated_by, updated_at)
    SELECT pack_id, 'Dashboard', 'change', NULL, spec, updated_at, updated_by, updated_at FROM dashboards;
  DROP TABLE dashboards;
  ALTER TABLE dashboards_named RENAME TO dashboards;
`;

/** Where a dashboard comes from: the pack's file, the default (a pack with none), or made on the page. */
export type DashboardOrigin = "pack" | "default" | "made";
/** The older one-word answer: the change made on the page, the pack's block, or the default. */
export type DashboardSource = "override" | "pack" | "default";

export interface PackDashboard {
  name: string;
  audience: Audience;
  origin: DashboardOrigin;
  /** A pack's (or the default) dashboard changed on the page; a made one is always "changed". */
  changed: boolean;
  dashboard: Dashboard;
  source: DashboardSource;
  /** The pack has its own dashboards (so a reset goes back to the pack's, not to the default). */
  packHasOwn: boolean;
  /** The public sees this whole dashboard (it is the pack's public dashboard, or one of them). */
  isPublic: boolean;
  /** The public sees this dashboard's tiles marked public (a pack with no public dashboard: its first, for viewers). */
  publicTiles: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

interface Row {
  name: string;
  origin: "change" | "made";
  audience: Audience | null;
  spec: unknown;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
}

/** Everyone who may see a dashboard of this audience (the public too, for `public`). */
const levelOf = (a: Audience): "viewer" | "user" | "admin" => (a === "public" ? "viewer" : a);

export class DashboardStore {
  constructor(private readonly db: Database.Database) {}

  rows(packId: string): Row[] {
    const rows = this.db.prepare("SELECT name, origin, audience, spec, created_at, updated_by, updated_at FROM dashboards WHERE pack_id = ? ORDER BY created_at, name").all(packId) as {
      name: string;
      origin: "change" | "made";
      audience: string | null;
      spec: string;
      created_at: string;
      updated_by: string;
      updated_at: string;
    }[];
    return rows.map((r) => ({
      name: r.name,
      origin: r.origin,
      audience: (AUDIENCES as readonly string[]).includes(r.audience ?? "") ? (r.audience as Audience) : null,
      spec: JSON.parse(r.spec) as unknown,
      createdAt: r.created_at,
      updatedBy: r.updated_by,
      updatedAt: r.updated_at,
    }));
  }

  /** Keeps a change to the pack's dashboard `name`, or a made one; `was` renames it. */
  put(packId: string, row: { name: string; was?: string; origin: "change" | "made"; audience: Audience | null; spec: unknown }, by: string): void {
    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      const old = this.db.prepare("SELECT created_at FROM dashboards WHERE pack_id = ? AND name = ?").get(packId, row.was ?? row.name) as { created_at: string } | undefined;
      if (row.was !== undefined) this.db.prepare("DELETE FROM dashboards WHERE pack_id = ? AND name = ?").run(packId, row.was);
      this.db
        .prepare(
          `INSERT INTO dashboards (pack_id, name, origin, audience, spec, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (pack_id, name) DO UPDATE SET name = excluded.name, origin = excluded.origin, audience = excluded.audience, spec = excluded.spec, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        )
        .run(packId, row.name, row.origin, row.audience, JSON.stringify(row.spec), old?.created_at ?? now, by, now);
    });
    tx();
  }

  remove(packId: string, name: string): boolean {
    return this.db.prepare("DELETE FROM dashboards WHERE pack_id = ? AND name = ?").run(packId, name).changes > 0;
  }

  /**
   * A pack's dashboards in order: the pack's (or the default), each with the change made on the
   * page, then the ones made on the page, oldest first.
   */
  list(pack: PackSummary): PackDashboard[] {
    const rows = this.rows(pack.id);
    const own = pack.dashboards ?? (pack.dashboard ? [pack.dashboard] : []);
    const base: { d: Dashboard; origin: DashboardOrigin }[] = own.length ? own.map((d) => ({ d, origin: "pack" as const })) : [{ d: DEFAULT_DASHBOARD, origin: "default" as const }];
    const out: PackDashboard[] = [];
    const entry = (d: Dashboard, origin: DashboardOrigin, row: Row | null): PackDashboard => ({
      name: d.name,
      audience: d.audience,
      origin,
      changed: row !== null,
      dashboard: d,
      source: origin === "made" || row ? "override" : origin === "pack" ? "pack" : "default",
      packHasOwn: own.length > 0,
      isPublic: false,
      publicTiles: false,
      updatedBy: row?.updatedBy ?? null,
      updatedAt: row?.updatedAt ?? null,
    });
    for (const b of base) {
      const row = rows.find((r) => r.origin === "change" && sameName(r.name, b.d.name)) ?? null;
      // A saved change was checked when saved; if a newer server reads it differently, fall back.
      const read = row ? readDashboard(row.spec, []) : null;
      out.push(read && row ? entry({ ...read, name: b.d.name, audience: row.audience ?? b.d.audience }, b.origin, row) : entry(b.d, b.origin, null));
    }
    for (const row of rows) {
      if (row.origin !== "made" || out.some((o) => sameName(o.name, row.name))) continue;
      const read = readDashboard(row.spec, []);
      if (read) out.push(entry({ ...read, name: row.name, audience: row.audience ?? "viewer" }, "made", row));
    }
    const pub = out.filter((o) => o.audience === "public");
    for (const o of pub) o.isPublic = true;
    // Without a public dashboard, a pack with one dashboard for viewers shows its public tiles, as before.
    const first = out[0];
    if (!pub.length && first && first.audience === "viewer" && own.length <= 1) first.publicTiles = true;
    return out;
  }

  /** The dashboard `name` of a pack (case ignored), or its first. */
  of(pack: PackSummary, name?: string): PackDashboard | null {
    const all = this.list(pack);
    return name === undefined ? (all[0] ?? null) : (all.find((d) => sameName(d.name, name)) ?? null);
  }
}

/** What the public sees of a pack's dashboards: to tell whether a change reaches it. */
export function publicView(list: readonly PackDashboard[]): string {
  const pub = list.filter((d) => d.isPublic);
  if (pub.length) return JSON.stringify(pub.map((d) => d.dashboard));
  const f = list.find((d) => d.publicTiles);
  return f ? `tiles:${publicPart(f.dashboard)}` : "none";
}

/** The dashboard a public place shows for a pack: its public one (the picked one of several), else the fallback's public tiles. */
export function publicBoard(list: readonly PackDashboard[], pick?: string): { board: PackDashboard; all: boolean } | null {
  const pub = list.filter((d) => d.isPublic);
  if (pub.length) return { board: pub.find((d) => pick !== undefined && sameName(d.name, pick)) ?? pub[0]!, all: true };
  const f = list.find((d) => d.publicTiles);
  return f ? { board: f, all: false } : null;
}

/** Dashboards for other plugins (the status page and shares). */
export interface Dashboards {
  store: DashboardStore;
  /** A pack's dashboard (`name`, else its first) with every tile's data. */
  show(packId: string, q?: DashboardQuery, name?: string): PackDashboard & DashboardResult;
  /**
   * The dashboard the public sees for a pack, with every tile's data: its public dashboard (the
   * one `pick` names, when it has several) with every tile public, else the first dashboard's public
   * tiles; null when the public sees none.
   */
  forPublic(packId: string, q?: DashboardQuery, pick?: string): (PackDashboard & DashboardResult) | null;
}

export const DASHBOARDS = serviceKey<Dashboards>("dashboards.service");

const PACK_ID = { type: "string", pattern: "^[0-9a-f]{8}$", description: "Pack id." } as const;

/** `model=q9,format=json` → { model: "q9", format: "json" }. */
export function parseFilter(s: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (s ?? "").split(",")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** What a dashboard shows people without an account: its public tiles, in their groups, and how far back they read. */
export function publicPart(d: Dashboard): string {
  const groups = d.groups.map((g) => ({ title: g.title, tiles: g.tiles.filter((t) => t.public) })).filter((g) => g.tiles.length > 0);
  return JSON.stringify({ runs: d.runs, days: d.days ?? null, groups });
}

/** Only admins change what the public status page and shares show (docs/plans/audience-dashboards.md, section 5). */
function checkPublic(user: CallUser | null | undefined, before: readonly PackDashboard[], after: readonly PackDashboard[]): void {
  if (allows("admin", user) || publicView(before) === publicView(after)) return;
  throw new ActionError(
    "public_tiles_admin_only",
    "Only admins change what the public status page and shares show: a public dashboard, or the tiles marked public and the runs they read. Keep those as they are, or make your new tiles private.",
    403,
  );
}

/** Nobody gives a dashboard an audience they aren't in themselves (it would vanish for them). */
function checkAudience(user: CallUser | null | undefined, audience: Audience): void {
  if (allows(levelOf(audience), user)) return;
  throw new ActionError("audience_above_role", `Only ${audience}s may make a dashboard for ${audience}s.`, 403);
}

/** Whether the caller may see a dashboard; one they may not answers like one that doesn't exist. */
const maysee = (user: CallUser | null | undefined, d: PackDashboard) => allows(levelOf(d.audience), user);
/** A name already in use: named only to someone who sees that dashboard, so a name above the caller's role stays unknown. */
const taken = (user: CallUser | null | undefined, clash: PackDashboard, name: string) =>
  maysee(user, clash) ? new ActionError("name_taken", `This pack already has a dashboard called "${name}".`, 409) : new ActionError("name_taken", "That name can't be used for this pack's dashboards. Pick another.", 409);

function notFound(name: string): ActionError {
  return new ActionError("not_found", `This pack has no dashboard called "${name}".`, 404);
}

/** Job kinds that keep a site in order (pack tasks): their runs aren't on a dashboard. */
function upkeepKinds(services: Services): string[] {
  return services.has(JOB_KINDS) ? services.get(JOB_KINDS).list().filter((k) => k.upkeep).map((k) => k.name) : [];
}

function packOf(services: Services, id: string): PackSummary {
  const pack = services.get(PACKS).get(id);
  if (!pack) throw new ActionError("not_found", `No pack with id ${id}.`, 404);
  return pack;
}

const NAME = { type: "string", minLength: 1, maxLength: 40, description: "The dashboard's name (case ignored); default the first one the caller may see." } as const;
const AUDIENCE = { type: "string", enum: [...AUDIENCES], description: "Who sees it: public (the status page and shares too), viewer, user or admin." } as const;
const SPEC = {
  tiles: { type: "array", maxItems: 60, description: "Tiles, as a pack's `dashboard.tiles` writes them ({ metric: \"Load ms\", width: 2 })." },
  groups: { type: "array", maxItems: 20, description: "Named rows of tiles: [{ title, tiles }], instead of `tiles`." },
  runs: { type: "integer", minimum: 1, maximum: MAX_RUNS },
  days: { type: "integer", minimum: 1, maximum: 3650 },
  filters: { type: "array", items: { type: "string", minLength: 1, maxLength: 80 }, maxItems: 10 },
} as const;
type SpecInput = { tiles?: unknown[]; groups?: unknown[]; runs?: number; days?: number; filters?: string[] };

/** A dashboard's tiles and range as sent, checked; the name and audience are kept apart. */
function readSpec(spec: SpecInput): { raw: Record<string, unknown>; d: Dashboard } {
  const problems: string[] = [];
  const raw = Object.fromEntries(Object.entries(spec).filter(([k, v]) => v !== undefined && k in SPEC));
  const d = readDashboard(raw, problems);
  if (!d) throw new ActionError("bad_dashboard", problems[0] ?? "The dashboard isn't valid.", 400, { problems });
  return { raw, d };
}

/** A dashboard as its spec for a copy: what `readDashboard` reads back. */
export function specOf(d: Dashboard): Record<string, unknown> {
  const tile = (t: Dashboard["groups"][number]["tiles"][number]) => {
    const { type, arg, links, ...rest } = t;
    return { [type]: type === "links" ? links : arg, ...rest };
  };
  return { runs: d.runs, ...(d.days ? { days: d.days } : {}), filters: d.filters, groups: d.groups.map((g) => ({ ...(g.title ? { title: g.title } : {}), tiles: g.tiles.map(tile) })) };
}

export const dashboardsPlugin = definePlugin({
  name: "dashboards",
  migrations: [
    { id: 1, name: "init", sql: DASHBOARDS_SQL },
    { id: 2, name: "named", sql: DASHBOARDS_NAMED_SQL },
  ],
  setup({ store, services }) {
    const dashboards = new DashboardStore(store.db);
    const withData = (packId: string, d: PackDashboard, q: DashboardQuery) => {
      const pack = packOf(services, packId);
      const reviews = services.has(REVIEWS) ? services.get(REVIEWS) : null;
      return { ...d, ...dashboardData({ runs: services.get(RUNS_REPO), skipKinds: upkeepKinds(services), reviews, pack }, d.dashboard, q) };
    };
    services.provide(DASHBOARDS, {
      store: dashboards,
      show(packId, q = {}, name) {
        const d = dashboards.of(packOf(services, packId), name);
        if (!d) throw notFound(name ?? "");
        return withData(packId, d, q);
      },
      forPublic(packId, q = {}, pick) {
        const p = publicBoard(dashboards.list(packOf(services, packId)), pick);
        if (!p) return null;
        // A public dashboard is public as a whole: the per-tile switch is read only on the fallback.
        const board = p.all ? { ...p.board, dashboard: { ...p.board.dashboard, groups: p.board.dashboard.groups.map((g) => ({ ...g, tiles: g.tiles.map((t) => ({ ...t, public: true })) })) } } : p.board;
        return withData(packId, board, q);
      },
    });
  },
  actions: ({ services, events }) => {
    const svc = () => services.get(DASHBOARDS);
    /** The dashboards a caller may see, in order. */
    const visible = (pack: PackSummary, user: CallUser | null | undefined) => svc().store.list(pack).filter((d) => maysee(user, d));
    /** The named one, or the first the caller may see; one above their role is "not found". */
    const pick = (pack: PackSummary, user: CallUser | null | undefined, name: string | undefined): PackDashboard => {
      const list = visible(pack, user);
      const d = name === undefined ? list[0] : list.find((x) => sameName(x.name, name));
      if (!d) throw notFound(name ?? "");
      return d;
    };
    const brief = (d: PackDashboard) => ({ name: d.name, audience: d.audience, origin: d.origin, changed: d.changed, isPublic: d.isPublic, publicTiles: d.publicTiles, updatedBy: d.updatedBy, updatedAt: d.updatedAt });
    const answer = (pack: PackSummary, user: CallUser | null | undefined, d: PackDashboard) => ({ ...d, boards: visible(pack, user).map(brief) });
    const changed = (pack: PackSummary, name: string, how: "saved" | "made" | "reset" | "deleted", by: string) => events.append("dashboards.changed", { packId: pack.id, packName: pack.name, name, how, by });
    const by = (call: { user?: CallUser | null; client: string }) => call.user?.name ?? call.client;
    return [
      defineAction<{ id: string }>({
        name: "dashboards.list",
        pack: { pack: "id" },
        title: "A pack's dashboards the caller may see: name, audience (public, viewer, user, admin), where each comes from, whether the public sees it",
        method: "GET",
        path: "/packs/:id/dashboards",
        input: { type: "object", properties: { id: PACK_ID }, required: ["id"] },
        handler: ({ id }, call) => visible(packOf(services, id), call.user).map(brief),
      }),
      defineAction<{ id: string; name?: string; runs?: number; days?: number; filter?: string }>({
        name: "dashboards.get",
        pack: { pack: "id" },
        title: "A pack's dashboard: its tiles (the pack's, or as changed on its page) with each tile's numbers over the latest runs",
        method: "GET",
        path: "/packs/:id/dashboard",
        agent: {
          tool: "pack_dashboard",
          say: "Use it to answer questions about a pack across runs (which setup scores best, what got slower, which tests flip) without reading results one by one. `filter` picks param values such as model=q9. A pack can have several dashboards: `boards` in the answer lists them, `name` picks one.",
        },
        input: {
          type: "object",
          properties: {
            id: PACK_ID,
            name: NAME,
            runs: { type: "integer", minimum: 1, maximum: MAX_RUNS, description: "How many runs back, instead of the dashboard's." },
            days: { type: "integer", minimum: 1, maximum: 3650, description: "How many days back, instead of a number of runs." },
            filter: { type: "string", maxLength: 500, description: "Only runs with these param (or info) values: name=value, comma-separated." },
          },
          required: ["id"],
        },
        handler: ({ id, name, runs, days, filter }, call) => {
          const pack = packOf(services, id);
          const d = pick(pack, call.user, name);
          return { ...svc().show(id, { runs, days, filters: parseFilter(filter) }, d.name), boards: visible(pack, call.user).map(brief) };
        },
      }),
      defineAction<{ id: string }>({
        name: "dashboards.names",
        pack: { pack: "id" },
        title: "Names a pack's dashboard can use, found in its latest 50 runs: params, facts, metrics, texts, files, screenshots, flags, criteria, sections, tags and tests",
        method: "GET",
        path: "/packs/:id/dashboard/names",
        input: { type: "object", properties: { id: PACK_ID }, required: ["id"] },
        handler: ({ id }) => {
          const pack = packOf(services, id);
          const reviews = services.has(REVIEWS) ? services.get(REVIEWS) : null;
          return dashboardNames({ runs: services.get(RUNS_REPO), skipKinds: upkeepKinds(services), reviews, pack });
        },
      }),
      defineAction<{ id: string; name?: string; rename?: string; audience?: Audience } & SpecInput>({
        name: "dashboards.save",
        pack: { pack: "id" },
        title: "Change what one of a pack's dashboards shows, or its audience (kept on the server until reset to the pack's); a dashboard made on the page can be renamed",
        method: "POST",
        path: "/packs/:id/dashboard",
        input: {
          type: "object",
          properties: { id: PACK_ID, name: NAME, rename: { type: "string", minLength: 1, maxLength: 40, description: "A new name, for a dashboard made on the page." }, audience: AUDIENCE, ...SPEC },
          required: ["id"],
        },
        handler: ({ id, name, rename, audience, ...spec }, call) => {
          const pack = packOf(services, id);
          const d = pick(pack, call.user, name);
          const { raw, d: read } = readSpec(spec);
          const next = audience ?? d.audience;
          checkAudience(call.user, next);
          let newName = d.name;
          if (rename !== undefined && rename.trim() !== d.name) {
            if (d.origin !== "made") throw new ActionError("bad_dashboard", "A dashboard from the pack keeps its name; rename it in the pack's file.", 400);
            const p = nameProblem(rename);
            if (p) throw new ActionError("bad_dashboard", `The name ${p}`, 400);
            newName = rename.trim();
            const clash = sameName(newName, d.name) ? undefined : svc().store.list(pack).find((x) => sameName(x.name, newName));
            if (clash) throw taken(call.user, clash, newName);
          }
          const before = svc().store.list(pack);
          const after = before.map((x) => (x.name === d.name ? { ...x, name: newName, audience: next, dashboard: { ...read, name: newName, audience: next } } : x));
          checkPublic(call.user, before, relist(after));
          svc().store.put(id, { name: newName, ...(newName !== d.name ? { was: d.name } : {}), origin: d.origin === "made" ? "made" : "change", audience: d.origin === "made" ? next : audience !== undefined && audience !== packAudience(pack, d.name) ? audience : audience !== undefined ? null : keptAudience(svc().store, id, d.name), spec: raw }, by(call));
          changed(pack, newName, "saved", by(call));
          return answer(pack, call.user, svc().store.of(pack, newName)!);
        },
      }),
      defineAction<{ id: string; name: string; audience?: Audience; from?: string } & SpecInput>({
        name: "dashboards.create",
        pack: { pack: "id" },
        title: "Make a new dashboard for a pack on the server: a name, an audience, and tiles (or a copy of another of its dashboards, or the default)",
        method: "POST",
        path: "/packs/:id/dashboards",
        input: {
          type: "object",
          properties: {
            id: PACK_ID,
            name: { type: "string", minLength: 1, maxLength: 40, description: "Its name, unique in the pack." },
            audience: { ...AUDIENCE, description: "Who sees it (default viewer)." },
            from: { type: "string", minLength: 1, maxLength: 40, description: "Start as a copy: `default`, `empty`, or the name of one of the pack's dashboards. Default: the tiles sent, else empty." },
            ...SPEC,
          },
          required: ["id", "name"],
        },
        handler: ({ id, name, audience = "viewer", from, ...spec }, call) => {
          const pack = packOf(services, id);
          const p = nameProblem(name);
          if (p) throw new ActionError("bad_dashboard", `The name ${p}`, 400);
          const all = svc().store.list(pack);
          const clash = all.find((x) => sameName(x.name, name));
          if (clash) throw taken(call.user, clash, name.trim());
          if (all.length >= MAX_DASHBOARDS) throw new ActionError("too_many_dashboards", `A pack has at most ${MAX_DASHBOARDS} dashboards.`, 409);
          checkAudience(call.user, audience);
          let raw: Record<string, unknown>;
          if (from === undefined || from === "empty") raw = spec.tiles || spec.groups ? readSpec(spec).raw : { tiles: [] };
          else if (from === "default") raw = specOf(DEFAULT_DASHBOARD);
          else raw = specOf(pick(pack, call.user, from).dashboard);
          const { d: read } = readSpec(raw as SpecInput);
          const made: PackDashboard = { name: name.trim(), audience, origin: "made", changed: true, dashboard: { ...read, name: name.trim(), audience }, source: "override", packHasOwn: false, isPublic: false, publicTiles: false, updatedBy: null, updatedAt: null };
          checkPublic(call.user, all, relist([...all, made]));
          svc().store.put(id, { name: name.trim(), origin: "made", audience, spec: raw }, by(call));
          changed(pack, name.trim(), "made", by(call));
          return answer(pack, call.user, svc().store.of(pack, name.trim())!);
        },
      }),
      defineAction<{ id: string; name?: string }>({
        name: "dashboards.reset",
        pack: { pack: "id" },
        title: "Drop the changes made on the page to one of a pack's dashboards (it shows the pack's own again), or delete a dashboard made on the page",
        method: "DELETE",
        path: "/packs/:id/dashboard",
        input: { type: "object", properties: { id: PACK_ID, name: NAME }, required: ["id"] },
        handler: ({ id, name }, call) => {
          const pack = packOf(services, id);
          const d = pick(pack, call.user, name);
          const before = svc().store.list(pack);
          let after: PackDashboard[];
          if (d.origin === "made") after = before.filter((x) => x.name !== d.name);
          else {
            const own = (pack.dashboards ?? []).find((x) => sameName(x.name, d.name)) ?? DEFAULT_DASHBOARD;
            after = before.map((x) => (x.name === d.name ? { ...x, audience: own.audience, dashboard: own } : x));
          }
          checkPublic(call.user, before, relist(after));
          svc().store.remove(id, d.name);
          changed(pack, d.name, d.origin === "made" ? "deleted" : "reset", by(call));
          return d.origin === "made" ? answer(pack, call.user, pick(pack, call.user, undefined)) : answer(pack, call.user, svc().store.of(pack, d.name)!);
        },
      }),
    ];
  },
});

/** The audience the pack's own dashboard `name` has (the default's for a pack with none). */
function packAudience(pack: PackSummary, name: string): Audience {
  return (pack.dashboards ?? []).find((x) => sameName(x.name, name))?.audience ?? DEFAULT_DASHBOARD.audience;
}

/** The audience a change already keeps for the pack's dashboard `name` (null: the pack's). */
function keptAudience(store: DashboardStore, packId: string, name: string): Audience | null {
  return store.rows(packId).find((r) => r.origin === "change" && sameName(r.name, name))?.audience ?? null;
}

/** A changed list with `isPublic` and `publicTiles` worked out again, as `DashboardStore.list` does. */
function relist(list: PackDashboard[]): PackDashboard[] {
  const out = list.map((d) => ({ ...d, isPublic: d.audience === "public", publicTiles: false }));
  const first = out[0];
  const packOnes = out.filter((d) => d.origin === "pack").length;
  if (!out.some((d) => d.isPublic) && first && first.audience === "viewer" && packOnes <= 1) first.publicTiles = true;
  return out;
}
