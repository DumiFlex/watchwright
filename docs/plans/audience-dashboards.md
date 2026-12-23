# Dashboards for different audiences

Status: built (server #266, web in this PR). Decided in [research/teams-and-audience-dashboards.md](../research/teams-and-audience-dashboards.md) (question 1, "named dashboards with an audience"), after [pack access](pack-access.md) and the admin-only public tiles shipped.

A pack can have several dashboards. Each has a **name** and an **audience**: who may see it. One for the team with everything, one for the public with a few clear tiles, a "health" one for whoever watches the smoke runs. This is checked against `dev` as of December 2026: pack access, groups and the admin-only public part (`publicPart`, `public_tiles_admin_only`) are in.

## 1. What a dashboard is now

| Field | |
|---|---|
| `name` | Shown on its tab; unique in the pack (case ignored), 1 to 40 characters. |
| `audience` | `public`, `viewer` (default), `user` or `admin`: the access levels the server already has. |
| `runs`, `days`, `filters`, `tiles` / `groups` | As today. |

| Audience | Who sees it |
|---|---|
| `public` | everyone signed in, and the public: the status page and shared runs |
| `viewer` | anyone signed in who sees the pack |
| `user` | users and admins who see the pack |
| `admin` | admins |

With login off everyone is an admin, so every dashboard shows. Pack access comes first: someone who doesn't see the pack sees none of its dashboards. An audience is about **focus**, not secrecy: anyone who sees a pack can open every run its numbers come from. The help text says so.

Groups as an audience (the research's "groups as a label") are left out: inside a pack everyone with access reads every run, so a group audience could only change what is shown first, and pack access already keeps a pack to chosen groups.

## 2. In the pack file

```yaml
dashboards:
  - name: Team
    runs: 40
    groups:
      - title: Models
        tiles:
          - { leaderboard: model, columns: [score.quality, metric.AI s], width: 4 }
  - name: Public
    audience: public
    runs: 20
    tiles:
      - { outcome: true, width: 2 }
      - { leaderboard: model, columns: [score.quality, runs], width: 2 }
```

- `dashboard:` keeps working: one dashboard named **Dashboard** for `viewer`. A pack writes `dashboard:` or `dashboards:`, not both (a load problem). `dashboard:` may carry `name` and `audience` too.
- `dashboards:` holds 1 to 10 dashboards, names unique.
- `pack.ts` gets the same `dashboards?: DashboardInput[]`; `DashboardInput` gains `name?` and `audience?`.

## 3. What the public sees

- **The pack's public dashboard** is the first one with audience `public` (or the one an admin picked in Admin › Sharing, when there are several). All its tiles are public; the per-tile `public` switch isn't read there.
- **Without one, today's rule:** the first dashboard's tiles that are `public` (true by default). So nothing changes for existing packs.
- The per-tile switch shows in Customize only on that first dashboard and only while the pack has no public dashboard: the one place it means something.
- The status page shows each pack's public dashboard; a shared run shows its tiles for that one run. The kinds each place shows, and the pack's `share:` block, apply as now.
- Admin › Sharing gets a **Dashboard** pick per chosen pack when it has more than one public dashboard (`shares.set-dashboard` `{ boards: { <packId>: <name> } }`).

## 4. Dashboards made on the page

- Customize edits the dashboard on show. Its drawer gets the **name** and **audience** fields at the top.
- **New dashboard** (in the dashboard's menu next to Customize): name, audience, and start empty, from the default, or as a copy of the one on show. It opens in Customize.
- A dashboard from the pack file can be changed (kept on the server, as today) and reset to the pack's. Its name can't change (it is how the change finds its dashboard); its audience can.
- A dashboard made on the page can be renamed and **deleted**.
- Order: the pack's, then the ones made on the page, oldest first.
- A change to a pack's dashboard whose name the pack no longer has is dropped from the list (kept in the table, so it comes back if the name does).

## 5. Who may change what

- Making, changing, resetting or deleting a dashboard needs `user`, as now.
- **The public part needs `admin`**: making, changing, resetting or deleting a `public` dashboard, moving one to or from `public`, and, on the fallback dashboard, the public tiles and the runs they read (`publicPart`, as now). Refused with `403 public_tiles_admin_only`.
- **No audience above your own role:** a user can't make or move a dashboard to `admin` (it would vanish for them). `403 audience_above_role`.
- A dashboard above the caller's role answers `404 not_found`, like a hidden pack: its name doesn't leak.

## 6. Server

- `dashboards` migration 2: the table becomes `dashboards (pack_id, name, origin, audience, spec, position, updated_by, updated_at)`, key `(pack_id, name)`, where `origin` is `change` (a change to the pack's dashboard of that name) or `made` (made on the page). Old rows become `change` rows of the pack's first dashboard (today's only one): name `Dashboard`, or the name of the pack's `dashboard:` block.
- `PackSummary.dashboards: Dashboard[]` (each with `name`, `audience`); `PackSummary.dashboard` stays as the first, for older readers of the summary.
- `DashboardStore.list(pack)`: the pack's dashboards with their changes, then the ones made on the page. Each entry: `{ name, audience, origin: "pack" | "default" | "made", changed, dashboard, updatedBy, updatedAt }`.
- Actions:

| Action | Route | |
|---|---|---|
| `dashboards.list` | `GET /packs/:id/dashboards` | The dashboards the caller may see: name, audience, origin, changed, public (whether the public sees it). |
| `dashboards.get` | `GET /packs/:id/dashboard?name=` | As today, of the named one (default the first the caller may see). Adds `name`, `audience`, `origin`, `boards` (the list) to the answer. MCP `pack_dashboard` gets `name`. |
| `dashboards.save` | `POST /packs/:id/dashboard` | As today, with `name` (which one; default the first), `rename` and `audience`. |
| `dashboards.create` | `POST /packs/:id/dashboards` | `{ name, audience, from?: "empty" | "default" | <dashboard name>, …spec }`: a new dashboard made on the page. |
| `dashboards.reset` | `DELETE /packs/:id/dashboard?name=` | A pack's dashboard: drops the change. A made one: deletes it. |

- `DASHBOARDS.show(packId, q, name?)` and a new `DASHBOARDS.forPublic(packId, q, pick?)` that answers the public dashboard with every tile public, or the fallback. Shares and the status page use `forPublic`.
- `dashboards.changed` event on save, create and reset (`{ packId, name, how, by }`), for alerts and agents.

## 7. Web

- **Tabs** above the tiles (the kit's segmented control) when the person sees more than one dashboard, each with an audience mark (a globe for public, a lock for user/admin). The last pick is kept per pack in the browser. One dashboard: no tabs, as now.
- **Customize**: name and audience at the top (audience as a select with one line on what each means; `public` and `admin` disabled with a tip for those who can't pick them), **Delete** for a made one, **Use the pack's** for a changed pack one. The public tile switch only where it is read (section 3).
- **New dashboard** dialog: name, audience, start from.
- **Admin › Sharing**: the per-pack dashboard pick (section 3).
- Pack page and the runs list for one pack both show the tabs.

## 8. Docs and tests

- Site: Dashboards guide (a "Several dashboards" section, audiences, the public dashboard), Sharing guide (what the status page and shares show), Test packs (`dashboards:`), HTTP API, MCP (`name`). Skill references regenerated.
- Tests: pack loading (`dashboards:`, both written, duplicate names, audience values), the migration from a one-row table, list filtering by role, 404 above role, every admin-only change refused for a user, the public pick in shares and the status page, the fallback when a pack has no public dashboard, MCP `name`, and the web: tabs, Customize fields, New dashboard.
- Screenshots: pack page with tabs, Customize with audience, New dashboard, Admin › Sharing pick, status page; light, dark and phone.

## 9. Parts

1. This plan.
2. The server: pack format, migration, store, actions, shares and status page, events, tests, API and pack docs.
3. The web: tabs, Customize, New dashboard, Sharing pick, guides, screenshots.
