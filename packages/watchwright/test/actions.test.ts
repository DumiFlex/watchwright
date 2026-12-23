import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { ActionError, checkActions, checkInput, defineAction } from "../src/actions/registry.js";
import { BUILTIN_PLUGINS } from "../src/core/builtin.js";
import { definePlugin, migrationsOf } from "../src/core/plugin.js";
import { buildServer } from "../src/server/app.js";
import { openStore } from "../src/store/db.js";

const HOST = "127.0.0.1:7420";
const apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
});

const echo = definePlugin({
  name: "echo",
  actions: () => [
    defineAction<{ id: string; n?: number; flag?: boolean }>({
      name: "echo.get",
      title: "Echo",
      method: "GET",
      path: "/echo/:id",
      input: { type: "object", properties: { id: { type: "string", pattern: "^[a-z]+$" }, n: { type: "integer", minimum: 1 }, flag: { type: "boolean" } }, required: ["id"] },
      handler: (input, call) => ({ ...input, client: call.client }),
    }),
    defineAction<{ text: string }>({
      name: "echo.post",
      title: "Post",
      method: "POST",
      path: "/echo",
      status: 201,
      input: { type: "object", properties: { text: { type: "string", minLength: 1 } }, required: ["text"] },
      handler: ({ text }) => {
        if (text === "teapot") throw new ActionError("teapot", "I'm a teapot.", 418, { hint: "coffee" });
        return { text };
      },
    }),
    defineAction({ name: "echo.empty", title: "No input", method: "POST", path: "/echo/empty", handler: () => "ok" }),
  ],
});

async function make() {
  const plugins = [...BUILTIN_PLUGINS, echo];
  const store = openStore(":memory:", migrationsOf(plugins));
  const app = await buildServer({ store, port: 7420, plugins });
  app.addHook("onClose", async () => store.close());
  apps.push(app);
  return app;
}

describe("actions", () => {
  it("builds routes with path, query and body input", async () => {
    const app = await make();
    const get = await app.inject({ url: "/api/v1/echo/abc?n=3&flag=true", headers: { host: HOST, "x-watchwright-client": "my-agent" } });
    expect(get.json()).toEqual({ data: { id: "abc", n: 3, flag: true, client: "my-agent" } });
    const post = await app.inject({ method: "POST", url: "/api/v1/echo", headers: { host: HOST }, payload: { text: "hi" } });
    expect(post.statusCode).toBe(201);
    expect(post.json()).toEqual({ data: { text: "hi" } });
    const empty = await app.inject({ method: "POST", url: "/api/v1/echo/empty", headers: { host: HOST } });
    expect(empty.json()).toEqual({ data: "ok" });
  });

  it("validates input with the error envelope", async () => {
    const app = await make();
    const bad = await app.inject({ url: "/api/v1/echo/ABC", headers: { host: HOST } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe("invalid_input");
    const missing = await app.inject({ method: "POST", url: "/api/v1/echo", headers: { host: HOST }, payload: {} });
    expect(missing.json().error.code).toBe("invalid_input");
  });

  it("tells a caller about fields an action doesn't take instead of dropping them", async () => {
    const app = await make();
    const typo = await app.inject({ method: "POST", url: "/api/v1/echo", headers: { host: HOST }, payload: { text: "hi", txet: "x" } });
    expect(typo.statusCode).toBe(400);
    expect(typo.json().error).toEqual({ code: "invalid_input", message: 'echo.post doesn\'t take the field "txet". It takes: text.' });
    const query = await app.inject({ url: "/api/v1/echo/abc?count=3", headers: { host: HOST } });
    expect(query.statusCode).toBe(400);
    expect(query.json().error.message).toBe('echo.get doesn\'t take the field "count". It takes: n, flag.');
    const none = await app.inject({ method: "POST", url: "/api/v1/echo/empty", headers: { host: HOST }, payload: { a: 1, b: 2 } });
    expect(none.json().error.message).toBe('echo.empty doesn\'t take the fields "a", "b". It takes no input.');
    // The web page sends back whole objects it read; their extra fields are still dropped quietly.
    const page = await app.inject({ method: "POST", url: "/api/v1/echo", headers: { host: HOST, "x-watchwright-client": "web" }, payload: { text: "hi", shown: true } });
    expect(page.json()).toEqual({ data: { text: "hi" } });
  });

  it("checks input that comes without a route (MCP) as the route would, without converting types", () => {
    const action = defineAction<{ id: string; n?: number }>({
      name: "echo.check",
      title: "Check",
      method: "GET",
      path: "/check/:id",
      input: { type: "object", properties: { id: { type: "string", pattern: "^[a-z]+$" }, n: { type: "integer", minimum: 1, maximum: 5, default: 2 } }, required: ["id"] },
      handler: (input) => input,
    });
    const ok: Record<string, unknown> = { id: "abc" };
    checkInput(action, ok);
    expect(ok).toEqual({ id: "abc", n: 2 });
    const refused = (input: Record<string, unknown>) => {
      try {
        checkInput(action, input);
        return null;
      } catch (err) {
        return err instanceof ActionError ? `${err.code} ${err.status}: ${err.message}` : String(err);
      }
    };
    expect(refused({ id: "../x" })).toBe('invalid_input 400: input/id must match pattern "^[a-z]+$"');
    expect(refused({ id: "abc", n: 50 })).toBe("invalid_input 400: input/n must be <= 5");
    expect(refused({ id: "abc", n: "3" })).toBe("invalid_input 400: input/n must be integer");
    expect(refused({})).toBe("invalid_input 400: input must have required property 'id'");
    expect(refused({ id: "abc", m: 1 })).toBe('invalid_input 400: echo.check doesn\'t take the field "m". It takes: id, n.');
  });

  it("passes action errors through with their status and detail", async () => {
    const app = await make();
    const res = await app.inject({ method: "POST", url: "/api/v1/echo", headers: { host: HOST }, payload: { text: "teapot" } });
    expect(res.statusCode).toBe(418);
    expect(res.json()).toEqual({ error: { code: "teapot", message: "I'm a teapot.", detail: { hint: "coffee" } } });
  });

  it("lists every action with its schema", async () => {
    const app = await make();
    const res = await app.inject({ url: "/api/v1/actions", headers: { host: HOST } });
    const names = (res.json().data as { name: string }[]).map((a) => a.name);
    expect(names).toEqual(expect.arrayContaining(["core.events", "packs.add", "runs.start", "runs.stop", "echo.get"]));
    const get = (res.json().data as { name: string; path: string }[]).find((a) => a.name === "echo.get");
    expect(get?.path).toBe("/api/v1/echo/:id");
  });

  it("refuses bad declarations", () => {
    const a = (name: string, path = "/x") => defineAction({ name, title: "", method: "GET", path, handler: () => null });
    expect(() => checkActions([a("Bad")])).toThrow(/look like/);
    expect(() => checkActions([a("x.a"), a("x.a", "/y")])).toThrow(/Two actions are named/);
    const withInput = (name: string, path: string, key: string) =>
      defineAction({ name, title: "", method: "GET", path, input: { type: "object", properties: { [key]: { type: "string" } } }, handler: () => null });
    expect(() => checkActions([withInput("x.a", "/z/:id", "id"), withInput("x.b", "/z/:other", "other")])).toThrow(/use the route/);
    expect(() => checkActions([a("x.a", "/z/:id")])).toThrow(/must be an input property/);
  });

  it("answers GET /events, waiting for the next event", async () => {
    const app = await make();
    const { events } = app.watchwright;
    const head = events.head();
    setTimeout(() => events.append("demo.ping", { n: 1 }), 30);
    const res = await app.inject({ url: `/api/v1/events?after=${head}&wait=5`, headers: { host: HOST } });
    const data = res.json().data as { events: { type: string }[]; next: number };
    expect(data.events.map((e) => e.type)).toEqual(["demo.ping"]);
    expect(data.next).toBe(head + 1);
    const none = await app.inject({ url: `/api/v1/events?after=${data.next}&wait=0`, headers: { host: HOST } });
    expect(none.json().data.events).toEqual([]);
    const tooLong = await app.inject({ url: "/api/v1/events?wait=500", headers: { host: HOST } });
    expect(tooLong.statusCode).toBe(400);
  });
});
