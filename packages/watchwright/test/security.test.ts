import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { BUILTIN_PLUGINS } from "../src/core/builtin.js";
import { migrationsOf } from "../src/core/plugin.js";
import { fileCsp } from "../src/jobs/recorder.js";
import { AUTH_STORE } from "../src/plugins/auth/plugin.js";
import { ownTrace } from "../src/plugins/runs/plugin.js";
import { APP_CSP, buildServer } from "../src/server/app.js";
import { openStore, type Store } from "../src/store/db.js";
import { startHarness } from "./helpers/harness.js";

// Hardening for servers people reach over a network (guide/safety.md, "What pages may do").

const PORT = 7420;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://${HOST}`;
const PASSWORD = "correct horse battery";

const open: { app: FastifyInstance; store: Store; dirs: string[] }[] = [];
afterEach(async () => {
  for (const { app, store, dirs } of open.splice(0)) {
    await app.close();
    store.close();
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
});

async function make(o: { publicUrls?: string[]; webRoot?: string } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "ww-sec-"));
  const store = openStore(path.join(dir, "watchwright.db"), migrationsOf(BUILTIN_PLUGINS));
  const app = await buildServer({ store, port: PORT, login: true, ...(o.publicUrls ? { publicUrls: o.publicUrls } : {}), ...(o.webRoot ? { webRoot: o.webRoot } : {}) });
  open.push({ app, store, dirs: [dir, ...(o.webRoot ? [o.webRoot] : [])] });
  const auth = app.watchwright.services.get(AUTH_STORE);
  const signIn = async (name: string, role: "viewer" | "user" | "admin", host = HOST, origin = ORIGIN) => {
    await auth.add({ name, password: PASSWORD, role });
    const res = await app.inject({ method: "POST", url: "/api/v1/auth/signin", headers: { host, origin }, payload: { name, password: PASSWORD } });
    expect(res.statusCode).toBe(200);
    const set = res.headers["set-cookie"];
    return { cookie: String(set).split(";")[0]!, setCookie: String(set) };
  };
  const call = async (method: "GET" | "POST" | "DELETE", url: string, cookie: string, body?: unknown) => {
    const res = await app.inject({ method, url: `/api/v1${url}`, headers: { host: HOST, origin: ORIGIN, cookie }, ...(body === undefined ? {} : { payload: body as object }) });
    return { status: res.statusCode, body: res.json() as { data?: Record<string, unknown>; error?: { code: string } } };
  };
  return { app, store, dir, auth, signIn, call };
}

describe("headers", () => {
  it("marks every answer: no type guessing, no framing by other sites", async () => {
    const { app } = await make();
    const res = await app.inject({ url: "/api/v1/health", headers: { host: HOST } });
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers["referrer-policy"]).toBe("same-origin");
    expect(res.headers["content-security-policy"]).toBe("frame-ancestors 'self'");
  });

  it("gives the web app's pages a policy that runs only the server's own scripts", async () => {
    const webRoot = mkdtempSync(path.join(tmpdir(), "ww-web-"));
    writeFileSync(path.join(webRoot, "index.html"), "<!doctype html><title>Watchwright</title>");
    const { app } = await make({ webRoot });
    for (const url of ["/", "/runs/abc"]) {
      const res = await app.inject({ url, headers: { host: HOST } });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-security-policy"]).toBe(APP_CSP);
    }
    expect(APP_CSP).toContain("script-src 'self'");
    expect(APP_CSP).not.toContain("unsafe-eval");
  });

  it("shows a run's HTML and XML files in a sandbox, and other files as they are", () => {
    for (const t of ["text/html; charset=utf-8", "application/xml", "image/svg+xml"]) expect(fileCsp(t)).toMatch(/^sandbox;/);
    for (const t of ["image/png", "video/webm", "application/pdf", "text/plain; charset=utf-8"]) expect(fileCsp(t)).toBe("frame-ancestors 'self'");
  });
});

describe("run files", () => {
  it("serves a recorded page with no script allowed", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ww-files-"));
    const h = await startHarness(dir);
    try {
      mkdirSync(path.join(dir, "runs", "0a1b2c3d", "files"), { recursive: true });
      writeFileSync(path.join(dir, "runs", "0a1b2c3d", "files", "page.html"), "<script>alert(1)</script>");
      const res = await h.app.inject({ url: "/api/v1/files/runs/0a1b2c3d/files/page.html", headers: { host: h.host } });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-security-policy"]).toMatch(/^sandbox;/);
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
    } finally {
      await h.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("trace viewer", () => {
  it("opens only this server's own traces", () => {
    expect(ownTrace("/api/v1/files/runs/0a1b2c3d/attempts/x/trace.zip", HOST)).toBe(true);
    expect(ownTrace(`${ORIGIN}/api/v1/files/runs/0a1b2c3d/trace.zip`, HOST)).toBe(true);
    expect(ownTrace("https://watchwright.home.lan/api/v1/files/runs/0a1b2c3d/trace.zip", "watchwright.home.lan")).toBe(true);
    expect(ownTrace("https://elsewhere.example/api/v1/files/runs/0a1b2c3d/trace.zip", HOST)).toBe(false);
    expect(ownTrace("//elsewhere.example/api/v1/files/runs/x/trace.zip", HOST)).toBe(false);
    expect(ownTrace("/somewhere/else.zip", HOST)).toBe(false);
    expect(ownTrace(["/api/v1/files/runs/a/t.zip", "https://elsewhere.example/t.zip"], HOST)).toBe(false);
  });

  it("refuses to load a trace from elsewhere", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ww-trace-"));
    const h = await startHarness(dir);
    try {
      const bad = await h.app.inject({ url: `/api/v1/trace-viewer/index.html?trace=${encodeURIComponent("https://elsewhere.example/t.zip")}`, headers: { host: h.host } });
      expect(bad.statusCode).toBe(400);
      const good = await h.app.inject({ url: `/api/v1/trace-viewer/index.html?trace=${encodeURIComponent(`http://${h.host}/api/v1/files/runs/0a1b2c3d/t.zip`)}`, headers: { host: h.host } });
      expect(good.statusCode).toBe(200);
    } finally {
      await h.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("who may do what", () => {
  it("keeps the server's folders, runners, agent setup and removing packs to admins", async () => {
    const { signIn, call } = await make();
    const admin = (await signIn("ada", "admin")).cookie;
    const user = (await signIn("uma", "user")).cookie;
    for (const [method, url, body] of [
      ["GET", "/folders?path=/", undefined],
      ["DELETE", "/folders/recent", undefined],
      ["POST", "/folders/open", { path: "/" }],
      ["POST", "/runners", { name: "PC" }],
      ["POST", "/agents/install", { folder: "/tmp" }],
      ["DELETE", "/packs/0a1b2c3d", undefined],
    ] as const) {
      const r = await call(method, url, user, body);
      expect(r.status, `${method} ${url}`).toBe(403);
    }
    expect((await call("POST", "/runners", admin, { name: "PC" })).status).toBe(201);
    const places = await call("GET", "/folders/places", user);
    expect(places.status).toBe(200);
    expect(places.body.data).toMatchObject({ recent: [], canOpen: false });
    expect(typeof places.body.data?.home).toBe("string");
  });

  it("shows sign-in events to admins only", async () => {
    const { app, signIn, call } = await make();
    const admin = (await signIn("ada", "admin")).cookie;
    const user = (await signIn("uma", "user")).cookie;
    await app.inject({ method: "POST", url: "/api/v1/auth/signin", headers: { host: HOST, origin: ORIGIN }, payload: { name: "ada", password: "wrong password here" } });
    const types = async (cookie: string) => ((await call("GET", "/events?limit=1000", cookie)).body.data as unknown as { events: { type: string }[] }).events.map((e) => e.type);
    expect(await types(admin)).toEqual(expect.arrayContaining(["auth.signed-in", "auth.signin-failed"]));
    expect((await types(user)).filter((t) => t.startsWith("auth."))).toEqual([]);
  });
});

describe("cookies", () => {
  it("are Secure at an https:// public address, even when the proxy in front isn't trusted", async () => {
    const { signIn } = await make({ publicUrls: ["https://watchwright.home.lan"] });
    const viaProxy = await signIn("ada", "admin", "watchwright.home.lan", "https://watchwright.home.lan");
    expect(viaProxy.setCookie).toMatch(/; Secure/);
    const local = await signIn("bea", "admin");
    expect(local.setCookie).not.toMatch(/; Secure/);
  });
});
