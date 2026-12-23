import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { BUILTIN_PLUGINS } from "../src/core/builtin.js";
import { migrationsOf } from "../src/core/plugin.js";
import { AUTH_STORE } from "../src/plugins/auth/plugin.js";
import { readDashboards } from "../src/plugins/packs/dashboard.js";
import { RunsRepo } from "../src/plugins/runs/repo.js";
import { buildServer } from "../src/server/app.js";
import { openStore, type Store } from "../src/store/db.js";
import { cleanTempDirs, tempDir, writeFiles } from "./helpers/fixtures.js";

// Several dashboards per pack, each with an audience (docs/plans/audience-dashboards.md): the
// pack format, who sees which, who may change what, dashboards made on the page, and what the
// public status page and shares show.

const HOST = "127.0.0.1:7420";
const PASSWORD = "correct horse battery";

const open: { app: FastifyInstance; store: Store }[] = [];
afterEach(async () => {
  for (const { app, store } of open.splice(0)) {
    await app.close();
    store.close();
  }
  cleanTempDirs();
});

const TWO = `dashboards:
  - name: Team
    runs: 40
    tiles:
      - { outcome: true }
      - { note: Internal, public: true }
  - name: Public
    audience: public
    tiles:
      - { outcome: true, width: 2 }
      - { metric: Load ms, public: false }
  - name: Admins
    audience: admin
    tiles:
      - { failures: true }
`;

interface Board {
  name: string;
  audience: string;
  origin: string;
  changed: boolean;
  isPublic: boolean;
  publicTiles: boolean;
}
type Reply = { data?: Record<string, unknown> & { boards?: Board[]; name?: string }; error?: { code: string; message: string } };

async function make(dashboards: string, opts: { login?: boolean; dataDir?: string } = {}) {
  const login = opts.login ?? true;
  const store = openStore(opts.dataDir ?? ":memory:", migrationsOf(BUILTIN_PLUGINS));
  const app = await buildServer({ store, port: 7420, plugins: BUILTIN_PLUGINS, login });
  open.push({ app, store });
  const cookies: Record<string, string> = {};
  if (login) {
    const auth = app.watchwright.services.get(AUTH_STORE);
    for (const [name, role] of [["ada", "admin"], ["uma", "user"], ["vic", "viewer"]] as const) {
      await auth.add({ name, password: PASSWORD, role });
      const res = await app.inject({ method: "POST", url: "/api/v1/auth/signin", headers: { host: HOST, origin: `http://${HOST}` }, payload: { name, password: PASSWORD } });
      cookies[name] = String(res.headers["set-cookie"]).split(";")[0]!;
    }
  }
  const call = async (method: "GET" | "POST" | "DELETE", url: string, who: "ada" | "uma" | "vic" | "anon" = "ada", body?: unknown) => {
    const headers: Record<string, string> = { host: HOST, origin: `http://${HOST}` };
    if (who !== "anon" && cookies[who]) headers.cookie = cookies[who];
    const res = await app.inject({ method, url: `/api/v1${url}`, headers, ...(body === undefined ? {} : { payload: body as object }) });
    return { status: res.statusCode, ...(res.json() as Reply) };
  };
  const dir = tempDir("ww-pack-");
  writeFiles(dir, {
    "pack.yaml": `name: Shop\nsite: { key: shop-${Math.random().toString(36).slice(2, 8)}, baseURL: http://127.0.0.1:9/ }\n${dashboards}`,
    "tests/home.yaml": "id: H1\ntitle: Home\nsteps:\n  - goto: /\n",
  });
  const added = await call("POST", "/packs", "ada", { path: dir });
  const packId = String(added.data!.id);
  return { app, store, call, packId, dir, added };
}

const names = (bs: Board[] | undefined) => (bs ?? []).map((b) => b.name);

describe("the dashboards block", () => {
  it("reads several dashboards, each with a name and an audience", () => {
    const problems: string[] = [];
    const list = readDashboards(undefined, [{ name: "Team", tiles: [{ outcome: true }] }, { name: "Public", audience: "public", tiles: [] }], problems);
    expect(problems).toEqual([]);
    expect(list.map((d) => [d.name, d.audience])).toEqual([
      ["Team", "viewer"],
      ["Public", "public"],
    ]);
    // `dashboard:` is one dashboard called "Dashboard", for viewers.
    expect(readDashboards({ tiles: [{ outcome: true }] }, undefined, problems).map((d) => [d.name, d.audience])).toEqual([["Dashboard", "viewer"]]);
    expect(readDashboards(undefined, undefined, problems)).toEqual([]);
  });

  it("says what is wrong with them", () => {
    const check = (one: unknown, list: unknown) => {
      const problems: string[] = [];
      readDashboards(one, list, problems);
      return problems;
    };
    expect(check({ tiles: [] }, [{ name: "A", tiles: [] }])).toEqual(["A pack has `dashboard` or `dashboards`, not both."]);
    expect(check(undefined, [])).toEqual(["`dashboards` must be a list of 1 to 10 dashboards."]);
    expect(check(undefined, [{ tiles: [] }])).toEqual(["`dashboards[1]` needs a `name`."]);
    expect(check(undefined, [{ name: "A", tiles: [] }, { name: "a", tiles: [] }])).toEqual(['`dashboards[2].name`: two dashboards are called "a".']);
    expect(check(undefined, [{ name: "A", audience: "team", tiles: [] }])).toEqual(["`dashboards[1].audience` must be public, viewer, user, admin."]);
    expect(check(undefined, [{ name: "x".repeat(41), tiles: [] }])).toEqual(["`dashboards[1].name` must be at most 40 characters."]);
  });

  it("refuses a pack that writes both, with the reason", async () => {
    const { added } = await make("dashboard: { tiles: [{ outcome: true }] }\ndashboards: [{ name: A, tiles: [] }]\n", { login: false });
    expect(added.data!.status).toBe("error");
    expect(String((added.data!.problems as string[]).join("\n"))).toContain("`dashboard` or `dashboards`, not both");
  });
});

describe("who sees which dashboard", () => {
  it("lists only the dashboards a role may see, and answers not found for the rest", async () => {
    const { call, packId } = await make(TWO);
    const list = async (who: "ada" | "uma" | "vic") => names((await call("GET", `/packs/${packId}/dashboards`, who)).data as unknown as Board[]);
    expect(await list("ada")).toEqual(["Team", "Public", "Admins"]);
    expect(await list("uma")).toEqual(["Team", "Public"]);
    expect(await list("vic")).toEqual(["Team", "Public"]);

    const got = await call("GET", `/packs/${packId}/dashboard?name=public`, "vic");
    expect(got.status).toBe(200);
    expect(got.data).toMatchObject({ name: "Public", audience: "public", origin: "pack", isPublic: true });
    expect(names(got.data!.boards)).toEqual(["Team", "Public"]);
    // No name: the first the caller may see.
    expect((await call("GET", `/packs/${packId}/dashboard`, "vic")).data!.name).toBe("Team");

    const hidden = await call("GET", `/packs/${packId}/dashboard?name=Admins`, "uma");
    expect(hidden.status).toBe(404);
    expect(hidden.error?.code).toBe("not_found");
    expect((await call("GET", `/packs/${packId}/dashboard?name=Admins`, "ada")).status).toBe(200);
    // A user can't change or reset it either.
    expect((await call("POST", `/packs/${packId}/dashboard`, "uma", { name: "Admins", tiles: [] })).status).toBe(404);
    expect((await call("DELETE", `/packs/${packId}/dashboard?name=Admins`, "uma")).status).toBe(404);
  });

  it("shows every dashboard with login off", async () => {
    const { call, packId } = await make(TWO, { login: false });
    expect(names((await call("GET", `/packs/${packId}/dashboards`)).data as unknown as Board[])).toEqual(["Team", "Public", "Admins"]);
  });
});

describe("dashboards made on the page", () => {
  it("makes, renames and deletes one, and keeps the pack's ones in front", async () => {
    const { call, packId, app } = await make(TWO);
    const made = await call("POST", `/packs/${packId}/dashboards`, "uma", { name: "Health", from: "Team" });
    expect(made.status).toBe(200);
    expect(made.data).toMatchObject({ name: "Health", audience: "viewer", origin: "made", changed: true, updatedBy: "uma", dashboard: { runs: 40, groups: [{ tiles: [{ type: "outcome" }, { type: "note" }] }] } });
    expect(names(made.data!.boards)).toEqual(["Team", "Public", "Health"]);

    expect((await call("POST", `/packs/${packId}/dashboards`, "uma", { name: "health" })).error?.code).toBe("name_taken");
    expect((await call("POST", `/packs/${packId}/dashboards`, "uma", { name: "Empty" })).data).toMatchObject({ dashboard: { groups: [{ tiles: [] }] } });
    expect((await call("POST", `/packs/${packId}/dashboards`, "uma", { name: "Std", from: "default" })).data).toMatchObject({ dashboard: { groups: [{ tiles: [{ type: "outcome" }, { type: "duration" }, { type: "failures" }] }] } });
    // A name only an admin's dashboard has is refused without being named.
    const hidden = await call("POST", `/packs/${packId}/dashboards`, "uma", { name: "admins" });
    expect(hidden.error?.code).toBe("name_taken");
    expect(hidden.error?.message).not.toMatch(/admins/i);
    // Copying one you can't see is "not found".
    expect((await call("POST", `/packs/${packId}/dashboards`, "uma", { name: "Copy", from: "Admins" })).status).toBe(404);

    const renamed = await call("POST", `/packs/${packId}/dashboard`, "uma", { name: "Health", rename: "Smoke health", audience: "user", tiles: [{ flaky: true }] });
    expect(renamed.status).toBe(200);
    expect(renamed.data).toMatchObject({ name: "Smoke health", audience: "user", dashboard: { groups: [{ tiles: [{ type: "flaky" }] }] } });
    expect(names(renamed.data!.boards)).toEqual(["Team", "Public", "Smoke health", "Empty", "Std"]);
    expect(names((await call("GET", `/packs/${packId}/dashboards`, "vic")).data as unknown as Board[])).toEqual(["Team", "Public", "Empty", "Std"]);
    // A pack's dashboard keeps its name.
    expect((await call("POST", `/packs/${packId}/dashboard`, "uma", { name: "Team", rename: "Crew", tiles: [] })).error?.code).toBe("bad_dashboard");

    const gone = await call("DELETE", `/packs/${packId}/dashboard?name=Smoke%20health`, "uma");
    expect(gone.status).toBe(200);
    expect(names(gone.data!.boards)).toEqual(["Team", "Public", "Empty", "Std"]);
    const events = app.watchwright.events.after(0).filter((e) => e.type === "dashboards.changed").map((e) => [e.data.name, e.data.how]);
    expect(events).toEqual([
      ["Health", "made"],
      ["Empty", "made"],
      ["Std", "made"],
      ["Smoke health", "saved"],
      ["Smoke health", "deleted"],
    ]);
  });

  it("changes a pack's dashboard and its audience until reset", async () => {
    const { call, packId } = await make(TWO);
    const saved = await call("POST", `/packs/${packId}/dashboard`, "uma", { name: "Team", audience: "user", tiles: [{ outcome: true }] });
    expect(saved.data).toMatchObject({ name: "Team", audience: "user", origin: "pack", changed: true, source: "override" });
    expect(names((await call("GET", `/packs/${packId}/dashboards`, "vic")).data as unknown as Board[])).toEqual(["Public"]);
    // Changing the tiles again keeps the audience it was given.
    expect((await call("POST", `/packs/${packId}/dashboard`, "uma", { name: "Team", tiles: [{ flaky: true }] })).data).toMatchObject({ audience: "user" });
    const reset = await call("DELETE", `/packs/${packId}/dashboard?name=Team`, "uma");
    expect(reset.data).toMatchObject({ name: "Team", audience: "viewer", changed: false, source: "pack", dashboard: { runs: 40 } });
  });

  it("keeps dashboards to the roles that may have them", async () => {
    const { call, packId } = await make(TWO);
    for (const body of [{ name: "Mine", audience: "admin" }]) expect((await call("POST", `/packs/${packId}/dashboards`, "uma", body)).error?.code).toBe("audience_above_role");
    expect((await call("POST", `/packs/${packId}/dashboard`, "uma", { name: "Team", audience: "admin", tiles: [] })).error?.code).toBe("audience_above_role");
    expect((await call("POST", `/packs/${packId}/dashboards`, "vic", { name: "Mine" })).status).toBe(403);
    expect((await call("POST", `/packs/${packId}/dashboards`, "ada", { name: "Mine", audience: "admin" })).status).toBe(200);
  });

  it("leaves what the public sees to admins", async () => {
    const { call, packId } = await make(TWO);
    const refused = [
      ["POST", `/packs/${packId}/dashboards`, { name: "Open", audience: "public" }],
      ["POST", `/packs/${packId}/dashboard`, { name: "Public", tiles: [{ outcome: true }] }],
      ["POST", `/packs/${packId}/dashboard`, { name: "Team", audience: "public", tiles: [] }],
      ["POST", `/packs/${packId}/dashboard`, { name: "Public", audience: "viewer", tiles: [{ outcome: true, width: 2 }, { metric: "Load ms", public: false }] }],
    ] as const;
    for (const [method, url, body] of refused) {
      const r = await call(method, url, "uma", body);
      expect(r.error?.code, JSON.stringify(body)).toBe("public_tiles_admin_only");
    }
    // The Team dashboard isn't what the public sees (the pack has a public one), so its tiles are a user's to change.
    expect((await call("POST", `/packs/${packId}/dashboard`, "uma", { name: "Team", tiles: [{ outcome: true }, { metric: "Load ms" }] })).status).toBe(200);
    expect((await call("POST", `/packs/${packId}/dashboards`, "ada", { name: "Open", audience: "public" })).status).toBe(200);
    expect((await call("DELETE", `/packs/${packId}/dashboard?name=Open`, "uma")).error?.code).toBe("public_tiles_admin_only");
    expect((await call("DELETE", `/packs/${packId}/dashboard?name=Open`, "ada")).status).toBe(200);
  });

  it("puts the public tile switch only where it is read", async () => {
    const one = await make("dashboard: { tiles: [{ outcome: true }] }\n", { login: false });
    const b1 = (await one.call("GET", `/packs/${one.packId}/dashboards`)).data as unknown as Board[];
    expect(b1.map((b) => [b.name, b.publicTiles, b.isPublic])).toEqual([["Dashboard", true, false]]);
    // A new public dashboard takes over from the tiles.
    const made = await one.call("POST", `/packs/${one.packId}/dashboards`, "ada", { name: "Status", audience: "public", from: "default" });
    expect(made.data!.boards!.map((b) => [b.name, b.publicTiles, b.isPublic])).toEqual([
      ["Dashboard", false, false],
      ["Status", false, true],
    ]);
    const two = await make(TWO.replace("audience: public", "audience: viewer"), { login: false });
    const b2 = (await two.call("GET", `/packs/${two.packId}/dashboards`)).data as unknown as Board[];
    expect(b2.every((b) => !b.publicTiles && !b.isPublic)).toBe(true);
  });
});

describe("the public places", () => {
  const run = (store: Store, packId: string, dir: string) => {
    const repo = new RunsRepo(store.db);
    repo.insertRun({ id: "0000000a", pack_id: packId, pack_name: "Shop", pack_path: dir, site_key: "shop", job_kind: "test", tests: "[]", params: "{}", options: "{}", label: "nightly", status: "finished", started_by: "web", created_at: "2026-11-01T10:00:00.000Z" });
    repo.insertAttempt({ id: "00000000000a", runId: "0000000a", kind: "test", itemId: "H1", title: "Home", number: 1, of: 1, parentId: null, folder: () => "runs/0000000a/00000000000a" });
    repo.finishAttempt("00000000000a", { status: "passed", flags: [], metrics: { "Load ms": { value: 900, unit: "ms" } }, notes: [], texts: {}, log: [], error: null });
  };
  const tiles = (pack: { tiles: { tiles: { tile: { type: string } }[] }[] }) => pack.tiles.flatMap((g) => g.tiles.map((t) => t.tile.type));

  it("shows the pack's public dashboard as a whole, the one an admin picked of several", async () => {
    const { call, packId, store, dir } = await make(TWO);
    run(store, packId, dir);
    expect((await call("POST", "/shares/dashboard", "ada", { on: true, packs: [packId] })).status).toBe(200);
    const status = async () => ((await call("GET", "/public/status", "anon")).data as unknown as { packs: { tiles: { tiles: { tile: { type: string } }[] }[] }[] }).packs[0]!;
    // Every tile of the public dashboard, `public: false` or not; nothing of Team's.
    expect(tiles(await status())).toEqual(["outcome", "metric"]);

    await call("POST", `/packs/${packId}/dashboards`, "ada", { name: "Numbers", audience: "public", tiles: [{ metric: "Load ms" }, { stat: "passrate" }] });
    expect(tiles(await status())).toEqual(["outcome", "metric"]);
    expect((await call("POST", "/shares/dashboard", "ada", { boards: { [packId]: "numbers" } })).data).toMatchObject({ boards: { [packId]: "numbers" } });
    expect(tiles(await status())).toEqual(["metric", "stat"]);
    expect((await call("POST", "/shares/dashboard", "ada", { boards: { nope: "x" } })).status).toBe(400);

    // A shared run shows the same dashboard's tiles for that one run.
    const share = await call("POST", "/shares", "ada", { run: "0000000a" });
    const token = String((share.data as { token: string }).token);
    const shared = (await call("GET", `/shared/${token}`, "anon")).data as unknown as { tiles: { tiles: { tile: { type: string } }[] }[] };
    expect(tiles({ tiles: shared.tiles })).toEqual(["metric", "stat"]);
  });

  it("falls back to the first dashboard's public tiles, and shows none for a pack with only private dashboards", async () => {
    const one = await make("dashboard:\n  tiles:\n    - { outcome: true }\n    - { note: Internal, public: false }\n");
    run(one.store, one.packId, one.dir);
    await one.call("POST", "/shares/dashboard", "ada", { on: true, packs: [one.packId] });
    const s1 = ((await one.call("GET", "/public/status", "anon")).data as unknown as { packs: { tiles: { tiles: { tile: { type: string } }[] }[] }[] }).packs[0]!;
    expect(tiles(s1)).toEqual(["outcome"]);

    const priv = await make(TWO.replace("audience: public", "audience: user"));
    run(priv.store, priv.packId, priv.dir);
    await priv.call("POST", "/shares/dashboard", "ada", { on: true, packs: [priv.packId] });
    const s2 = ((await priv.call("GET", "/public/status", "anon")).data as unknown as { packs: { tiles: unknown }[] }).packs[0]!;
    expect(s2.tiles).toBeNull();
  });
});

describe("the store", () => {
  it("moves a change kept before named dashboards onto the pack's dashboard", () => {
    const dataDir = tempDir("ww-data-");
    const first = migrationsOf(BUILTIN_PLUGINS);
    first.dashboards = first.dashboards!.slice(0, 1);
    const old = openStore(dataDir, first);
    old.db.prepare("INSERT INTO dashboards (pack_id, spec, updated_by, updated_at) VALUES (?, ?, ?, ?)").run("0000beef", JSON.stringify({ runs: 7, tiles: [{ flaky: true }] }), "ada", "2026-11-01T10:00:00.000Z");
    old.close();
    const store = openStore(dataDir, migrationsOf(BUILTIN_PLUGINS));
    const rows = store.db.prepare("SELECT pack_id, name, origin, audience, spec, created_at, updated_by FROM dashboards").all();
    store.close();
    expect(rows).toEqual([{ pack_id: "0000beef", name: "Dashboard", origin: "change", audience: null, spec: JSON.stringify({ runs: 7, tiles: [{ flaky: true }] }), created_at: "2026-11-01T10:00:00.000Z", updated_by: "ada" }]);
  });
});
