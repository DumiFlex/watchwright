import { randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { ActionError, defineAction, type ActionCall } from "../../actions/registry.js";
import { ROLES, type CallUser, type CredentialHeaders, type Login, type Role } from "../../core/access.js";
import { LOGIN, LOGIN_OPTIONS } from "../../core/keys.js";
import { definePlugin } from "../../core/plugin.js";
import { serviceKey } from "../../core/services.js";
import { errorBody } from "../../server/errors.js";
import { DEFAULT_SSO, groupsOf, mergeSso, OidcClient, peerTest, publicSso, roleFromGroups, type OidcPerson, type SsoSettings } from "./sso.js";
import { AuthStore, cleanGroups, GROUPS_SQL, IDENTITIES_SQL, INVITES_SQL, SESSION_DAYS, SQL, SSO_SQL, type UserInfo } from "./store.js";
import { Throttle } from "./throttle.js";

// Login (docs/plans/self-hosting.md, section 2): accounts with three roles, the web page's sign-in
// cookie, API tokens for the CLI, scripts and agents, and the one-time setup code for the first
// admin. The tables are always there, so `watchwright users add` works before login is turned on;
// requests are only checked when the server starts with login on (`serve --auth`).

export const AUTH_STORE = serviceKey<AuthStore>("auth-store");

export const COOKIE = "ww_session";

/** The cookie's value from a Cookie header, or null. */
export function cookieValue(header: string | undefined, name = COOKIE): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim()) || null;
  }
  return null;
}

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearer(header: string | undefined): string | null {
  const m = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return m ? m[1]! : null;
}

function sessionCookie(value: string, secure: boolean, maxAgeS: number): string {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeS}${secure ? "; Secure" : ""}`;
}

/** The hosts of the https:// public addresses (`watchwright.home.lan`). */
function httpsHosts(urls: readonly string[]): Set<string> {
  const hosts = new Set<string>();
  for (const u of urls) {
    try {
      const url = new URL(u);
      if (url.protocol === "https:") hosts.add(url.host.toLowerCase());
    } catch {
      // publicAddresses() refuses bad addresses at start.
    }
  }
  return hosts;
}

const userOut = (u: UserInfo) => ({ id: u.id, name: u.name, displayName: u.displayName, role: u.role });

const ID = { type: "string", pattern: "^[0-9a-f]{12}$" } as const;
const ROLE = { type: "string", enum: ROLES } as const;

/** The signed-in person a call comes from; refuses calls with nobody (login off and not signed in). */
function me(call: ActionCall): CallUser {
  if (!call.user) throw new ActionError("sign_in_needed", "This is about the signed-in person, and nobody is signed in (login is off on this server).", 400);
  return call.user;
}

interface State {
  store: AuthStore;
  throttle: Throttle;
  setupCode: string | null;
  sweep: NodeJS.Timeout | null;
  sso: SsoSettings;
  /** Whether an address is the proxy that may set the sign-in header. */
  fromProxy: (ip: string | undefined) => boolean;
  oidc: OidcClient;
  /** People signed in by the header lately, so every request doesn't write their account. */
  byHeader: Map<string, { user: CallUser | null; at: number }>;
  /** When a header from elsewhere than the proxy was last logged (once a minute is enough). */
  refusedAt: number;
  /**
   * Provider sign-ins whose name is taken by an account with a password, waiting for the person to
   * prove that password (to link) or ask for a separate account; by the `ww_link` cookie's value.
   */
  links: Map<string, PendingLink>;
}

interface PendingLink {
  person: OidcPerson;
  /** The account with the same name. */
  account: string;
  at: number;
}

/** How long a sign-in waits to be linked. */
const LINK_MS = 10 * 60_000;

/** How long a header sign-in is remembered before the account is looked at again. */
const HEADER_CACHE_MS = 60_000;

/** Sets the settings and what follows from them. */
function applySso(state: State, sso: SsoSettings): void {
  state.sso = sso;
  state.fromProxy = sso.header.on ? peerTest(sso.header.from) : () => false;
  state.byHeader.clear();
}
const states = new WeakMap<object, State>();

export const authPlugin = definePlugin({
  name: "auth",
  pages: [{ name: "account", title: "Your account", path: "/account", icon: "UserRound", menu: "more", order: 88, loginOnly: true, words: "password tokens sign out profile" }],
  migrations: [
    { id: 1, name: "init", sql: SQL },
    { id: 2, name: "invites", sql: INVITES_SQL },
    { id: 3, name: "sso", sql: SSO_SQL },
    { id: 4, name: "groups", sql: GROUPS_SQL },
    { id: 5, name: "identities", sql: IDENTITIES_SQL },
  ],
  setup(ctx) {
    const store = new AuthStore(ctx.store.db);
    const options = ctx.services.get(LOGIN_OPTIONS);
    const state: State = { store, throttle: new Throttle(), setupCode: null, sweep: null, sso: DEFAULT_SSO, fromProxy: () => false, oidc: new OidcClient(), byHeader: new Map(), refusedAt: 0, links: new Map() };
    applySso(state, { ...DEFAULT_SSO, ...store.config<SsoSettings>("sso") });
    if (options.on) {
      store.sweep();
      state.sweep = setInterval(() => store.sweep(), 24 * 60 * 60_000);
      state.sweep.unref();
      if (store.count() === 0) state.setupCode = randomBytes(12).toString("base64url");
    }
    states.set(ctx, state);
    ctx.services.provide(AUTH_STORE, store);
    // Single sign-on through a header the reverse proxy sets after its own sign-in (forward auth).
    // Only the proxy may set it: from anywhere else, the request is refused.
    const headerUser = (name: string, headers: CredentialHeaders): CallUser | null => {
      if (!state.fromProxy(headers.peer)) {
        if (Date.now() - state.refusedAt > 60_000) {
          state.refusedAt = Date.now();
          ctx.events.append("auth.header-refused", { header: state.sso.header.user, from: headers.peer ?? null });
        }
        return null;
      }
      const groups = state.sso.header.groups ? groupsOf(headers.header?.(state.sso.header.groups) ?? "") : [];
      const key = `${name.toLowerCase()}\n${groups.join(",")}`;
      const cached = state.byHeader.get(key);
      if (cached && Date.now() - cached.at < HEADER_CACHE_MS) return cached.user;
      const subject = name.toLowerCase();
      const { role, refused } = roleFromGroups(state.sso, groups, store.bySubject("header", subject) !== null);
      const user = refused ? null : store.external("header", subject, { name, groups }, role);
      const all = user ? cleanGroups([...user.groups, ...user.ssoGroups]) : [];
      const who: CallUser | null = user ? { id: user.id, name: user.name, role: user.role, via: "session", ...(all.length > 0 ? { groups: all } : {}) } : null;
      if (state.byHeader.size > 1000) state.byHeader.clear();
      state.byHeader.set(key, { user: who, at: Date.now() });
      return who;
    };
    const login: Login = {
      on: options.on,
      identify(headers: CredentialHeaders): CallUser | null {
        const token = bearer(headers.authorization);
        if (token) return store.byToken(token);
        const proxied = state.sso.header.on ? headers.header?.(state.sso.header.user)?.trim() : undefined;
        if (proxied) return headerUser(proxied, headers);
        const cookie = cookieValue(headers.cookie);
        return cookie ? store.session(cookie) : null;
      },
      // A first admin made another way (`watchwright users add` while the server runs) ends setup too.
      setupCode: () => {
        if (state.setupCode && store.count() > 0) state.setupCode = null;
        return state.setupCode;
      },
    };
    ctx.services.provide(LOGIN, login);
  },
  close(ctx) {
    const s = states.get(ctx);
    if (s?.sweep) clearInterval(s.sweep);
  },
  actions: (ctx) => {
    const store = ctx.services.get(AUTH_STORE);
    return [
      defineAction({
        name: "auth.me",
        pack: "none",
        title: "Who is signed in, and whether login is on",
        method: "GET",
        path: "/auth/me",
        access: "public",
        handler: (_input, call) => {
          const login = ctx.services.get(LOGIN);
          const user = call.user ? store.user(call.user.id) : null;
          const sso = states.get(ctx)!.sso;
          return {
            on: login.on,
            user: user ? { ...userOut(user), hasPassword: user.hasPassword, signins: user.signins, via: call.user!.via, ...(call.user!.tokenId ? { tokenId: call.user!.tokenId } : {}) } : null,
            setupNeeded: login.on && login.setupCode() !== null,
            signin: { oidc: login.on && sso.oidc.on ? sso.oidc.name : null, passwords: sso.passwords },
          };
        },
      }),
      defineAction({
        name: "auth.users",
        pack: "none",
        title: "Every user with their role, how they sign in and when they were last seen",
        method: "GET",
        path: "/auth/users",
        access: "admin",
        handler: () => store.users(),
      }),
      defineAction<{ name: string; password?: string; role: Role; displayName?: string }>({
        name: "auth.add-user",
        pack: "none",
        title: "Add a user with a role (admin, user or viewer) and a password",
        method: "POST",
        path: "/auth/users",
        status: 201,
        access: "admin",
        secret: ["password"],
        input: {
          type: "object",
          properties: { name: { type: "string" }, password: { type: "string" }, role: ROLE, displayName: { type: "string" } },
          required: ["name", "role"],
        },
        handler: (input) => store.add(input),
      }),
      defineAction<{ id: string; role?: Role; password?: string; disabled?: boolean; displayName?: string; groups?: string[] }>({
        name: "auth.change-user",
        pack: "none",
        title: "Change a user's role, password, name shown, groups (for pack access) or whether they can sign in",
        method: "POST",
        path: "/auth/users/:id",
        access: "admin",
        secret: ["password"],
        input: {
          type: "object",
          properties: {
            id: ID,
            role: ROLE,
            password: { type: "string" },
            disabled: { type: "boolean" },
            displayName: { type: "string", description: "Empty to show the user name" },
            groups: { type: "array", items: { type: "string", minLength: 1, maxLength: 200 }, maxItems: 50, description: "Groups an admin puts the user in, for pack access (the sign-in provider's groups are added to them)." },
          },
          required: ["id"],
        },
        handler: async ({ id, ...change }) => {
          const user = await store.update(id, change);
          if (change.password !== undefined) store.endSessions(id);
          return user;
        },
      }),
      defineAction<{ id: string }>({
        name: "auth.remove-user",
        pack: "none",
        title: "Remove a user with their sign-ins and tokens",
        method: "DELETE",
        path: "/auth/users/:id",
        access: "admin",
        destructive: true,
        explain: ({ id }) => `Remove the user ${store.user(id)?.name ?? id}, with their sign-ins and tokens.`,
        input: { type: "object", properties: { id: ID }, required: ["id"] },
        handler: ({ id }, call) => {
          if (call.user?.id === id) throw new ActionError("not_allowed", "You can't remove yourself.", 409);
          if (!store.remove(id)) throw new ActionError("not_found", `No user with id ${id}.`, 404);
          return { removed: id };
        },
      }),
      defineAction<{ id: string; into: string }>({
        name: "auth.merge-users",
        pack: "none",
        title: "Merge an account into another: its single sign-on links and API tokens move over, then it is removed",
        method: "POST",
        path: "/auth/users/:id/merge",
        access: "admin",
        destructive: true,
        explain: ({ id, into }) => `Merge the user ${store.user(id)?.name ?? id} into ${store.user(into)?.name ?? into}: its sign-ins and tokens move over, then it is removed.`,
        input: { type: "object", properties: { id: ID, into: { ...ID, description: "The account to keep" } }, required: ["id", "into"] },
        handler: ({ id, into }, call) => {
          const from = store.user(id);
          const result = store.merge(id, into);
          states.get(ctx)!.byHeader.clear();
          ctx.events.append("auth.users-merged", { from: from?.name ?? id, into: result.into.name, by: call.user?.name ?? null, ...result.moved });
          return result;
        },
      }),
      defineAction({
        name: "auth.signins",
        pack: "none",
        title: "The single sign-on identities linked to your account",
        method: "GET",
        path: "/auth/signins",
        access: "viewer",
        handler: (_input, call) => store.signins(me(call).id),
      }),
      defineAction<{ id: string }>({
        name: "auth.remove-signin",
        pack: "none",
        title: "Unlink a single sign-on identity from an account (yours, or anyone's for an admin); not its only way in",
        method: "DELETE",
        path: "/auth/signins/:id",
        access: "viewer",
        input: { type: "object", properties: { id: ID }, required: ["id"] },
        handler: ({ id }, call) => {
          const u = me(call);
          const s = store.signin(id);
          if (!s || (s.userId !== u.id && u.role !== "admin")) throw new ActionError("not_found", `No linked sign-in with id ${id}.`, 404);
          store.unlink(id);
          states.get(ctx)!.byHeader.clear();
          ctx.events.append("auth.signin-unlinked", { user: store.user(s.userId)?.name ?? s.userId, source: s.source, by: u.name });
          return { removed: id };
        },
      }),
      defineAction({
        name: "auth.invites",
        pack: "none",
        title: "Invitations nobody has used yet",
        method: "GET",
        path: "/auth/invites",
        access: "admin",
        handler: () => store.invites(),
      }),
      defineAction<{ role: Role; days?: number; note?: string }>({
        name: "auth.add-invite",
        pack: "none",
        title: "Make a one-time link that lets someone make their own account with this role",
        method: "POST",
        path: "/auth/invites",
        status: 201,
        access: "admin",
        input: {
          type: "object",
          properties: { role: ROLE, days: { type: "integer", minimum: 1, maximum: 30, default: 7 }, note: { type: "string", description: "Who it is for, to tell invitations apart" } },
          required: ["role"],
        },
        handler: ({ role, days, note }, call) => {
          const { code, info } = store.addInvite(role, { days, note, by: call.user?.name });
          return { code, ...info };
        },
      }),
      defineAction<{ id: string }>({
        name: "auth.remove-invite",
        pack: "none",
        title: "Take back an invitation",
        method: "DELETE",
        path: "/auth/invites/:id",
        access: "admin",
        input: { type: "object", properties: { id: ID }, required: ["id"] },
        handler: ({ id }) => {
          if (!store.removeInvite(id)) throw new ActionError("not_found", `No invitation with id ${id}.`, 404);
          return { removed: id };
        },
      }),
      defineAction<{ all?: boolean }>({
        name: "auth.tokens",
        pack: "none",
        title: "Your API tokens (an admin can list everyone's with all)",
        method: "GET",
        path: "/auth/tokens",
        access: "viewer",
        input: { type: "object", properties: { all: { type: "boolean" } } },
        handler: ({ all }, call) => {
          const u = me(call);
          if (all && u.role !== "admin") throw new ActionError("not_allowed", "Only an admin can list everyone's tokens.", 403);
          return store.tokens(all ? undefined : u.id);
        },
      }),
      defineAction<{ name: string; days?: number }>({
        name: "auth.add-token",
        pack: "none",
        title: "Make an API token for the CLI, a script or an agent; it is shown this once",
        method: "POST",
        path: "/auth/tokens",
        status: 201,
        access: "viewer",
        input: { type: "object", properties: { name: { type: "string" }, days: { type: "integer", minimum: 1, maximum: 3650 } }, required: ["name"] },
        handler: ({ name, days }, call) => {
          const u = me(call);
          const { token, info } = store.addToken(u.id, name, { days });
          return { token, ...info };
        },
      }),
      defineAction<{ id: string }>({
        name: "auth.remove-token",
        pack: "none",
        title: "Remove an API token: whatever uses it can't call any more",
        method: "DELETE",
        path: "/auth/tokens/:id",
        access: "viewer",
        input: { type: "object", properties: { id: ID }, required: ["id"] },
        handler: ({ id }, call) => {
          const u = me(call);
          const t = store.token(id);
          if (!t || (t.userId !== u.id && u.role !== "admin")) throw new ActionError("not_found", `No token with id ${id}.`, 404);
          store.removeToken(id);
          return { removed: id };
        },
      }),
      defineAction({
        name: "auth.sso",
        pack: "none",
        title: "Single sign-on settings: OpenID Connect, the trusted header, group roles (the client secret only as whether there is one)",
        method: "GET",
        path: "/auth/sso",
        access: "admin",
        handler: () => publicSso(states.get(ctx)!.sso),
      }),
      defineAction<Record<string, unknown>>({
        name: "auth.set-sso",
        pack: "none",
        title: "Change single sign-on settings; with OpenID Connect on, the provider must answer first",
        method: "POST",
        path: "/auth/sso",
        access: "admin",
        input: {
          type: "object",
          properties: {
            oidc: {
              type: "object",
              properties: {
                on: { type: "boolean" },
                name: { type: "string", description: "What the sign-in button says: Sign in with <name>." },
                issuer: { type: "string", description: "The provider's address (its discovery document is at <issuer>/.well-known/openid-configuration)." },
                clientId: { type: "string" },
                clientSecret: { type: "string", description: "Left out: the saved one stays. Empty: a public client." },
                scopes: { type: "string" },
                groupsClaim: { type: "string" },
              },
            },
            header: {
              type: "object",
              properties: {
                on: { type: "boolean" },
                user: { type: "string", description: "The header with the user name, such as Remote-User." },
                groups: { type: "string", description: "The header with the groups; empty: none." },
                from: { type: "array", items: { type: "string" }, description: "The proxy's addresses or ranges; the header counts only from these." },
              },
            },
            roles: { type: "array", items: { type: "object", properties: { group: { type: "string" }, role: ROLE }, required: ["group", "role"] } },
            otherRole: { type: "string", enum: ["none", ...ROLES] },
            passwords: { type: "boolean", description: "Everyone may sign in with a password too; off: only admins." },
          },
        },
        handler: async (input, call) => {
          const state = states.get(ctx)!;
          const next = mergeSso(state.sso, input);
          if (next.oidc.on) {
            try {
              await state.oidc.configuration(next.oidc);
            } catch (err) {
              throw new ActionError("provider_unreachable", `The provider at ${next.oidc.issuer} didn't answer with its OpenID settings: ${err instanceof Error ? err.message : String(err)}`, 400);
            }
          }
          store.setConfig("sso", next);
          applySso(state, next);
          ctx.events.append("auth.sso-changed", { by: call.user?.name ?? null, oidc: next.oidc.on, header: next.header.on });
          return publicSso(next);
        },
      }),
    ];
  },
  routes(app, ctx) {
    const state = states.get(ctx)!;
    const { store, throttle } = state;
    const on = ctx.services.get(LOGIN_OPTIONS).on;
    // The browser reached us over HTTPS when the connection says so (or a trusted proxy does), or
    // when it used an https:// public address: behind a proxy that isn't trusted the connection
    // looks like plain HTTP, and the sign-in cookies must still be Secure there.
    const secureHosts = httpsHosts(ctx.services.get(LOGIN_OPTIONS).publicUrls);
    const isHttps = (req: FastifyRequest) => req.protocol === "https" || secureHosts.has((req.headers.host ?? "").toLowerCase());
    const signedIn = (req: FastifyRequest, reply: FastifyReply, user: UserInfo) => {
      const raw = store.startSession(user.id, req.headers["user-agent"]);
      reply.header("set-cookie", sessionCookie(raw, isHttps(req), SESSION_DAYS * 24 * 60 * 60));
      return { data: { user: userOut(user) } };
    };

    app.post<{ Body: { name?: unknown; password?: unknown } }>("/auth/signin", { config: { access: "public" } }, async (req, reply) => {
      if (!on) return reply.code(409).send(errorBody("login_off", "Login is off on this server; there's nothing to sign in to."));
      const { name, password } = req.body ?? {};
      if (typeof name !== "string" || typeof password !== "string" || !name.trim()) return reply.code(400).send(errorBody("bad_input", "Send { name, password }."));
      const keys = [`name:${name.trim().toLowerCase()}`, `ip:${req.ip}`];
      const wait = throttle.waitMs(keys);
      if (wait > 0) {
        reply.header("retry-after", Math.ceil(wait / 1000));
        return reply.code(429).send(errorBody("too_many_tries", `Too many wrong sign-ins. Try again in ${Math.ceil(wait / 1000)} seconds.`));
      }
      const user = await store.signIn(name, password);
      if (!user) {
        throttle.failed(keys);
        ctx.events.append("auth.signin-failed", { name: name.trim().slice(0, 64), ip: req.ip });
        return reply.code(401).send(errorBody("wrong_sign_in", "That name and password don't match an account that can sign in."));
      }
      throttle.cleared(keys);
      if (!state.sso.passwords && user.role !== "admin") {
        const via = state.sso.oidc.on ? `Sign in with ${state.sso.oidc.name} instead.` : "Ask an admin how to sign in.";
        return reply.code(403).send(errorBody("passwords_off", `Signing in with a password is off on this server. ${via}`));
      }
      ctx.events.append("auth.signed-in", { user: user.name, ip: req.ip });
      return signedIn(req, reply, user);
    });

    // A route rather than an action: it keeps the session that makes the change and ends the others.
    app.post<{ Body: { current?: unknown; password?: unknown } }>("/auth/password", { config: { access: "viewer", pack: "none" } }, async (req, reply) => {
      const u = req.watchwrightUser;
      if (!u) return reply.code(400).send(errorBody("sign_in_needed", "This changes the signed-in person's password, and nobody is signed in (login is off on this server)."));
      const { current, password } = req.body ?? {};
      if (typeof password !== "string") return reply.code(400).send(errorBody("bad_input", "Send { current, password }."));
      const user = store.user(u.id)!;
      const keys = [`name:${user.name.toLowerCase()}`, `ip:${req.ip}`];
      const wait = throttle.waitMs(keys);
      if (wait > 0) return reply.code(429).header("retry-after", Math.ceil(wait / 1000)).send(errorBody("too_many_tries", `Too many wrong passwords. Try again in ${Math.ceil(wait / 1000)} seconds.`));
      if (user.hasPassword && !(typeof current === "string" && (await store.signIn(user.name, current)))) {
        throttle.failed(keys);
        return reply.code(403).send(errorBody("wrong_password", "Your current password isn't right."));
      }
      try {
        await store.update(u.id, { password });
      } catch (err) {
        if (err instanceof ActionError) return reply.code(err.status).send(errorBody(err.code, err.message));
        throw err;
      }
      store.endSessions(u.id, u.via === "session" ? (cookieValue(req.headers.cookie) ?? undefined) : undefined);
      return { data: { changed: true } };
    });

    // What an invitation link is for, so the page can say so before anyone types.
    app.get<{ Querystring: { code?: string } }>("/auth/invite", { config: { access: "public" } }, async (req, reply) => {
      const inv = typeof req.query.code === "string" ? store.invite(req.query.code) : null;
      if (!inv) return reply.code(404).send(errorBody("bad_invite", "This invitation link isn't valid any more. Ask an admin for a new one."));
      return { data: { role: inv.role, expiresAt: inv.expiresAt } };
    });

    app.post<{ Body: { code?: unknown; name?: unknown; password?: unknown } }>("/auth/invite", { config: { access: "public" } }, async (req, reply) => {
      if (!on) return reply.code(409).send(errorBody("login_off", "Login is off on this server."));
      const { code, name, password } = req.body ?? {};
      const keys = [`ip:${req.ip}`, "invite"];
      const wait = throttle.waitMs(keys);
      if (wait > 0) return reply.code(429).header("retry-after", Math.ceil(wait / 1000)).send(errorBody("too_many_tries", `Too many tries. Try again in ${Math.ceil(wait / 1000)} seconds.`));
      if (typeof code !== "string" || typeof name !== "string" || typeof password !== "string") return reply.code(400).send(errorBody("bad_input", "Send { code, name, password }."));
      try {
        const user = await store.acceptInvite(code, name, password);
        if (!user) {
          throttle.failed(keys);
          return reply.code(404).send(errorBody("bad_invite", "This invitation link isn't valid any more. Ask an admin for a new one."));
        }
        ctx.events.append("auth.invite-used", { user: user.name, role: user.role });
        return signedIn(req, reply, user);
      } catch (err) {
        if (err instanceof ActionError) return reply.code(err.status).send(errorBody(err.code, err.message));
        throw err;
      }
    });

    // OpenID Connect: the sign-in button sends the browser to the provider (authorization code with
    // PKCE, state and nonce); the provider sends it back to the callback, which signs the person in.
    const OIDC_COOKIE = "ww_oidc";
    const oidcCookie = (value: string, secure: boolean, maxAgeS: number) => `${OIDC_COOKIE}=${value}; Path=/api/v1/auth/oidc; HttpOnly; SameSite=Lax; Max-Age=${maxAgeS}${secure ? "; Secure" : ""}`;
    const publicUrls = ctx.services.get(LOGIN_OPTIONS).publicUrls;
    /** The address the browser reached the server at: the --public-url with this host, else the request's own. */
    const origin = (req: FastifyRequest) => {
      const own = `${req.protocol}://${req.host}`;
      const match = publicUrls.map((u) => new URL(u).origin).find((o) => new URL(o).host === req.host);
      return match ?? own;
    };
    const failed = (reply: FastifyReply, message: string) => reply.redirect(`/#/signin?error=${encodeURIComponent(message)}`, 302);

    const LINK_COOKIE = "ww_link";
    const linkCookie = (value: string, secure: boolean, maxAgeS: number) => `${LINK_COOKIE}=${value}; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Max-Age=${maxAgeS}${secure ? "; Secure" : ""}`;
    /** Back to Your account's single sign-on card, with what went wrong. */
    const toAccount = (reply: FastifyReply, error?: string) => reply.redirect(`/#/account?section=sso-links${error ? `&error=${encodeURIComponent(error)}` : "&linked=1"}`, 302);

    app.get<{ Querystring: { link?: string } }>("/auth/oidc/start", { config: { access: "public" } }, async (req, reply) => {
      const { oidc } = state.sso;
      if (!on || !oidc.on) return failed(reply, "Single sign-on is off on this server.");
      // Linking from Your account: only a browser signed in to that account (not a token) may.
      let linkUser: string | undefined;
      if (req.query.link !== undefined) {
        const u = req.watchwrightUser;
        if (!u || u.via !== "session") return failed(reply, "Sign in first, then link your account from Your account.");
        linkUser = u.id;
      }
      try {
        const { url, state: key } = await state.oidc.start(oidc, `${origin(req)}/api/v1/auth/oidc/callback`, linkUser);
        reply.header("set-cookie", oidcCookie(key, isHttps(req), 600));
        return reply.redirect(url, 302);
      } catch (err) {
        req.log.warn({ err }, "OpenID Connect sign-in couldn't start");
        return failed(reply, `${oidc.name} didn't answer. Try again in a moment, or sign in with a password if you have one.`);
      }
    });

    app.get<{ Querystring: Record<string, string | undefined> }>("/auth/oidc/callback", { config: { access: "public" } }, async (req, reply) => {
      const { oidc } = state.sso;
      reply.header("set-cookie", oidcCookie("", isHttps(req), 0));
      if (!on || !oidc.on) return failed(reply, "Single sign-on is off on this server.");
      const q = req.query;
      if (q.error) return failed(reply, `${oidc.name} didn't sign you in: ${q.error_description ?? q.error}`);
      const key = q.state ?? "";
      const bound = cookieValue(req.headers.cookie, OIDC_COOKIE);
      // The browser that started the sign-in must be the one that finishes it.
      if (!key || !bound || bound.length !== key.length || !timingSafeEqual(Buffer.from(bound), Buffer.from(key))) return failed(reply, "This sign-in didn't start in this browser, or took too long. Try again.");
      let person;
      try {
        person = await state.oidc.finish(oidc, new URLSearchParams(req.query as Record<string, string>), key);
      } catch (err) {
        req.log.warn({ err }, "OpenID Connect sign-in failed");
        return failed(reply, `Signing in with ${oidc.name} didn't work: ${err instanceof Error ? err.message : String(err)}`);
      }
      const wanted = { name: person.name, displayName: person.displayName, groups: person.groups };
      if (person.linkUser) {
        // Linking from Your account: the browser must still be signed in to the account that asked.
        const u = req.watchwrightUser;
        if (!u || u.via !== "session" || u.id !== person.linkUser) return failed(reply, "You signed out while linking. Sign in and try again from Your account.");
        const linked = linkTo(u.id, person);
        if (typeof linked === "string") return toAccount(reply, linked);
        ctx.events.append("auth.signin-linked", { user: linked.name, source: "oidc", via: "account" });
        return toAccount(reply);
      }
      const known = store.bySubject("oidc", person.subject);
      const clash = known ? null : store.nameClash(person.name);
      if (clash) {
        // Someone with this name has an account with a password here: ask before making name-2.
        if (roleFromGroups(state.sso, person.groups, true).refused) return failed(reply, `Your ${oidc.name} account has no access to this Watchwright. Ask an admin to add one of your groups.`);
        const token = randomBytes(24).toString("base64url");
        const now = Date.now();
        for (const [k, p] of state.links) if (now - p.at > LINK_MS || state.links.size >= 1000) state.links.delete(k);
        state.links.set(token, { person, account: clash.name, at: now });
        reply.header("set-cookie", [oidcCookie("", isHttps(req), 0), linkCookie(token, isHttps(req), LINK_MS / 1000)]);
        return reply.redirect("/#/signin?link=1", 302);
      }
      const { role, refused } = roleFromGroups(state.sso, person.groups, known !== null);
      const user = refused ? null : store.external("oidc", person.subject, wanted, role);
      if (!user) {
        ctx.events.append("auth.signin-failed", { name: person.name.slice(0, 64), ip: req.ip, via: "oidc" });
        return failed(reply, refused ? `Your ${oidc.name} account has no access to this Watchwright. Ask an admin to add one of your groups.` : "Your account here is turned off. Ask an admin.");
      }
      ctx.events.append("auth.signed-in", { user: user.name, ip: req.ip, via: "oidc" });
      const raw = store.startSession(user.id, req.headers["user-agent"]);
      reply.header("set-cookie", [oidcCookie("", isHttps(req), 0), sessionCookie(raw, isHttps(req), SESSION_DAYS * 24 * 60 * 60)]);
      return reply.redirect("/#/", 302);
    });

    /** Links a provider's identity to an account and brings its groups and role over; an error message when it can't. */
    const linkTo = (userId: string, person: OidcPerson): UserInfo | string => {
      const { role, refused } = roleFromGroups(state.sso, person.groups, true);
      if (refused) return `Your ${state.sso.oidc.name} account's groups give no access here, so it can't be linked.`;
      try {
        store.link(userId, "oidc", person.subject, person.name);
      } catch (err) {
        if (err instanceof ActionError) return err.message;
        throw err;
      }
      return store.external("oidc", person.subject, { name: person.name, displayName: null, groups: person.groups }, role) ?? "Your account here is turned off. Ask an admin.";
    };
    /** The sign-in waiting to be linked, from the request's cookie; null when there is none (or it took too long). */
    const pendingLink = (req: FastifyRequest): { token: string; link: PendingLink } | null => {
      const token = cookieValue(req.headers.cookie, LINK_COOKIE);
      const link = token ? state.links.get(token) : undefined;
      if (!token || !link) return null;
      if (Date.now() - link.at > LINK_MS) {
        state.links.delete(token);
        return null;
      }
      return { token, link };
    };
    const linkGone = (reply: FastifyReply) => reply.code(404).send(errorBody("link_expired", "This sign-in took too long. Sign in with single sign-on again."));

    // What the sign-in page shows while a provider sign-in waits to be linked.
    app.get("/auth/link", { config: { access: "public", pack: "none" } }, async (req, reply) => {
      const p = pendingLink(req);
      if (!p) return linkGone(reply);
      return { data: { provider: state.sso.oidc.name, name: p.link.person.name, account: p.link.account } };
    });

    // Links the waiting sign-in to an account whose name and password the person knows, and signs in.
    app.post<{ Body: { name?: unknown; password?: unknown } }>("/auth/link", { config: { access: "public", pack: "none" } }, async (req, reply) => {
      if (!on || !state.sso.oidc.on) return reply.code(409).send(errorBody("login_off", "Single sign-on is off on this server."));
      const p = pendingLink(req);
      if (!p) return linkGone(reply);
      const { name, password } = req.body ?? {};
      if (typeof name !== "string" || typeof password !== "string" || !name.trim()) return reply.code(400).send(errorBody("bad_input", "Send { name, password }."));
      const keys = [`name:${name.trim().toLowerCase()}`, `ip:${req.ip}`];
      const wait = throttle.waitMs(keys);
      if (wait > 0) return reply.code(429).header("retry-after", Math.ceil(wait / 1000)).send(errorBody("too_many_tries", `Too many wrong sign-ins. Try again in ${Math.ceil(wait / 1000)} seconds.`));
      const account = await store.signIn(name, password);
      if (!account) {
        throttle.failed(keys);
        ctx.events.append("auth.signin-failed", { name: name.trim().slice(0, 64), ip: req.ip, via: "link" });
        return reply.code(401).send(errorBody("wrong_sign_in", "That name and password don't match an account that can sign in."));
      }
      throttle.cleared(keys);
      const linked = linkTo(account.id, p.link.person);
      if (typeof linked === "string") return reply.code(409).send(errorBody("not_linked", linked));
      state.links.delete(p.token);
      ctx.events.append("auth.signin-linked", { user: linked.name, source: "oidc", via: "sign-in", ip: req.ip });
      ctx.events.append("auth.signed-in", { user: linked.name, ip: req.ip, via: "oidc" });
      const raw = store.startSession(linked.id, req.headers["user-agent"]);
      reply.header("set-cookie", [linkCookie("", isHttps(req), 0), sessionCookie(raw, isHttps(req), SESSION_DAYS * 24 * 60 * 60)]);
      return { data: { user: userOut(linked) } };
    });

    // A different person who shares the name: make a separate account, as before linking existed.
    app.post("/auth/link/new", { config: { access: "public", pack: "none" } }, async (req, reply) => {
      if (!on || !state.sso.oidc.on) return reply.code(409).send(errorBody("login_off", "Single sign-on is off on this server."));
      const p = pendingLink(req);
      if (!p) return linkGone(reply);
      state.links.delete(p.token);
      const { person } = p.link;
      const known = store.bySubject("oidc", person.subject) !== null;
      const { role, refused } = roleFromGroups(state.sso, person.groups, known);
      const user = refused ? null : store.external("oidc", person.subject, { name: person.name, displayName: person.displayName, groups: person.groups }, role);
      reply.header("set-cookie", linkCookie("", isHttps(req), 0));
      if (!user) return reply.code(403).send(errorBody("no_access", refused ? `Your ${state.sso.oidc.name} account has no access to this Watchwright. Ask an admin to add one of your groups.` : "Your account here is turned off. Ask an admin."));
      ctx.events.append("auth.signed-in", { user: user.name, ip: req.ip, via: "oidc" });
      const raw = store.startSession(user.id, req.headers["user-agent"]);
      reply.header("set-cookie", [linkCookie("", isHttps(req), 0), sessionCookie(raw, isHttps(req), SESSION_DAYS * 24 * 60 * 60)]);
      return { data: { user: userOut(user) } };
    });

    app.post("/auth/link/cancel", { config: { access: "public", pack: "none" } }, async (req, reply) => {
      const p = pendingLink(req);
      if (p) state.links.delete(p.token);
      reply.header("set-cookie", linkCookie("", isHttps(req), 0));
      return { data: { cancelled: true } };
    });

    app.post("/auth/signout", { config: { access: "public" } }, async (req, reply) => {
      const raw = cookieValue(req.headers.cookie);
      if (raw) store.endSession(raw);
      reply.header("set-cookie", sessionCookie("", isHttps(req), 0));
      return { data: { signedOut: true } };
    });

    app.post<{ Body: { code?: unknown; name?: unknown; password?: unknown } }>("/auth/setup", { config: { access: "public" } }, async (req, reply) => {
      const { code, name, password } = req.body ?? {};
      const want = state.setupCode;
      if (!want || store.count() > 0) return reply.code(409).send(errorBody("set_up", "This server already has users. Sign in instead."));
      const keys = [`ip:${req.ip}`, "setup"];
      const wait = throttle.waitMs(keys);
      if (wait > 0) return reply.code(429).header("retry-after", Math.ceil(wait / 1000)).send(errorBody("too_many_tries", `Too many wrong codes. Try again in ${Math.ceil(wait / 1000)} seconds.`));
      if (typeof code !== "string" || !sameText(code, want)) {
        throttle.failed(keys);
        return reply.code(403).send(errorBody("wrong_code", "That setup code isn't right. It is in the server's log, in the line with the setup link."));
      }
      if (typeof name !== "string" || typeof password !== "string") return reply.code(400).send(errorBody("bad_input", "Send { code, name, password }."));
      try {
        const user = await store.add({ name, password, role: "admin" });
        state.setupCode = null;
        ctx.events.append("auth.set-up", { user: user.name });
        return signedIn(req, reply, user);
      } catch (err) {
        if (err instanceof ActionError) return reply.code(err.status).send(errorBody(err.code, err.message));
        throw err;
      }
    });
  },
});

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
