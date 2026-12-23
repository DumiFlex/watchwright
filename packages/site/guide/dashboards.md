# Dashboards

A pack's dashboard shows how its runs went over time, at a glance: outcomes and run times for a plain test pack, and for a pack whose runs are judged by numbers, scores or setups, those numbers, scores and setups. The pack says what its dashboard shows with a `dashboard` block; without one it shows outcomes, run times and the latest failures.

A pack's page shows its dashboard on its **Dashboard** tab, the one it opens on once the pack has run, and so does the runs list when its pack filter picks that pack. Pick a value of each filter, or another range (the last 10, 50 or 200 runs, the last 7 or 30 days), and every tile reads only those runs. Agents get the same numbers with the `pack_dashboard` tool.

A pack can have [several dashboards](#several-dashboards), each for its own audience: one for the team with everything, one for the public with a few clear tiles. The [public status page](./sharing#public-status-page) shows each pack's public dashboard (or, without one, its public tiles), and a [shared run](./sharing#share-links) starts with them for that one run.

Everything a tile shows is something any pack can record: `h.metric` and collectors' metrics, `h.text`, `h.file`, screenshots, flags, review scores, a run's params and the facts it saved with `info`, and tests' sections and tags.

## The `dashboard` block

```yaml
dashboard:
  runs: 40              # the latest 40 runs (default 20, at most 200)
  filters: [model]      # params the person viewing can pick at the top
  groups:
    - title: Models
      tiles:
        - { leaderboard: model, columns: [score.correct, score.quality, metric.AI s, flags.finding, runs], width: 4 }
        - { scatter: model, x: metric.AI s, y: score.quality, width: 2 }
        - { breakdown: section, measure: score.quality, split: model, width: 2 }
    - title: To look at
      tiles:
        - { unreviewed: true }
        - { lowest: quality, width: 2 }
        - { failures: true, kind: finding }
```

A smaller one, for a pack checked for passes and failures:

```yaml
dashboard:
  runs: 15
  tiles:
    - { matrix: true, split: format, width: 4 }
    - { failures: true, width: 2 }
    - { flaky: true }
    - { duration: true }
```

| Field | What it does |
|---|---|
| `tiles` | The tiles, in order. |
| `groups` | Instead of `tiles`: named rows of tiles, `{ title, tiles }`, so a long dashboard reads in parts. |
| `runs` | How many of the latest runs the tiles read (default 20, at most 200). Runs still queued don't count. |
| `days` | Instead of a number of runs: the runs of the last so many days. |
| `filters` | Params (or facts) the person viewing can pick a value of; the pick applies to every tile. |

In a `pack.ts`, the same block is the `dashboard` option of `pack({ … })`. A misspelled tile kind or field is a load problem with its place, like every other mistake in the pack file.

## Several dashboards

Write `dashboards` instead of `dashboard`, a list of up to 10, each with a `name` and an `audience`:

```yaml
dashboards:
  - name: Team
    runs: 40
    groups:
      - title: Models
        tiles:
          - { leaderboard: model, columns: [score.quality, metric.AI s, flags.finding], width: 4 }
      - title: To look at
        tiles:
          - { unreviewed: true }
          - { lowest: quality, width: 2 }
  - name: Public
    audience: public
    runs: 20
    tiles:
      - { outcome: true, width: 2 }
      - { leaderboard: model, columns: [score.quality, runs], width: 2 }
```

| Field | What it does |
|---|---|
| `name` | Shown on its tab. Each dashboard of a pack has its own (case doesn't count), up to 40 characters. |
| `audience` | Who sees it: `public`, `viewer` (the default), `user` or `admin`. |

| Audience | Who sees it |
|---|---|
| `public` | Everyone who sees the pack, and people without an account: the [status page](./sharing#public-status-page) and [shared runs](./sharing#share-links). |
| `viewer` | Everyone who sees the pack. |
| `user` | Users and admins who see the pack. |
| `admin` | Admins. |

A pack with more than one dashboard you may see shows a row of them above the tiles, a globe on the public ones and a lock on those for users or admins; your browser remembers the one you picked last, per pack. Everything else is as in a `dashboard` block. A pack writes `dashboard` or `dashboards`, not both; `dashboard` is one dashboard called "Dashboard" for viewers (it can take a `name` and an `audience` too). In a `pack.ts` the list is the `dashboards` option.

[Pack access](./safety#pack-access) comes first: someone who doesn't see a pack sees none of its dashboards. Within a pack, an audience is about what each person looks at first, not about secrets: anyone who sees a pack can open every run its tiles read. Without [login](./safety#login) everyone sees every dashboard.

### What the public sees

- **The pack's public dashboard**, the first with `audience: public`, as a whole: its tiles' own `public` field isn't read. When a pack has several, an admin picks which one in **Admin › Sharing**.
- **Without one**, a pack with a single dashboard for viewers shows that dashboard's tiles that are public (every tile unless it says `public: false`), as before.
- **A pack whose dashboards are all for signed-in people** shows no tiles on the status page or in shares.

## Tiles

A tile is its kind with a name (`metric: Load ms`) or `true` (`matrix: true`), plus fields.

### Numbers over time

| Tile | Shows |
|---|---|
| `outcome: true` | Passed, failed and broken per run. |
| `metric: <name>` | One metric per run, over the run's attempts: `of` is `mean` (default), `median`, `p90`, `sum`, `min`, `max` or `last`. `unit` overrides the metric's unit; `goal: { below: 1500 }` (or `above`) draws the line it should stay under (or over). |
| `score: <criterion>` | The mean review score of one criterion per run (`score: true`: every scale criterion), with how many attempts are scored so far. A yes counts 1, a no 0. |
| `choices: <criterion>` | How often each answer of a choices or yes/no criterion was given, per run. |
| `flags: <name or kind>` | How many attempts per run raised a flag: one by name, every flag of a kind (`flags: finding`), or any (`flags: true`). |
| `duration: true` | How long each run took, and the slowest tests (`limit`, default 5). |
| `stat: <measure>` | One number over the runs in range, with the change from as many runs before them. |

### Comparing setups

| Tile | Shows |
|---|---|
| `leaderboard: <param>` | One row per value of a param (or fact), with `columns` of measures (default `[passrate, score, runs]`) and the best value of each column marked. |
| `scatter: <param>` | Two measures, `x` and `y`, per value of a param: one dot each. |
| `breakdown: section` | One `measure` (default `passrate`) per section, `tag` or `test`; with `split`, one column per param value. |

### Which tests

| Tile | Shows |
|---|---|
| `matrix: true` | Tests down the side, runs across, each cell an attempt's outcome. With `split`, one grid per param value. |
| `flaky: true` | Tests whose outcome flipped between passing and not most often (`limit`, default 10). |
| `failures: true` | The latest failed or broken attempts, and attempts with a finding or robot flag, with their message (`kind: finding`: attempts with a finding, whatever their outcome). `limit`, default 10. |
| `lowest: <criterion>` | The attempts with the lowest mean score on a criterion, or with `lowest: metric.<name>`, the highest value of a metric. |
| `unreviewed: true` | How many attempts in range wait for a score, and the first of them. |

### What runs made

| Tile | Shows |
|---|---|
| `value: <param or info.fact>` | The latest run's value, and since when it has been the same. |
| `shot: <name>` | The latest screenshot with that name (`shot: true`: any); `compare: previous` adds the one before. |
| `output: <name>` | The latest `h.text` or `h.file` with that name. |
| `latest: true` | The latest run: status, counts, label, who started it, its params and facts. |

### Words and links

| Tile | Shows |
|---|---|
| `note: <Markdown>` | Your words: what the pack checks, who to ask. |
| `links: [...]` | Buttons: `{ preset: Nightly }` opens New run filled from a preset, `{ compare: last }` opens Compare for the last two runs, `{ export: true }` exports, `{ url: https://…, label: App }` opens a page. |

### Fields every tile has

| Field | What it does |
|---|---|
| `title` | Shown above the tile. Default: made from the kind and name. |
| `width` | 1 to 4 columns of the dashboard's grid (default 1; 2 for `leaderboard`, `matrix`, `breakdown` and `failures`). Phones show one column. |
| `test`, `tests`, `section`, `tag` | Only these tests' attempts. |
| `params` | Only runs with these values: `{ model: q9 }`. |
| `split` | One series (or grid) per value of this param, in one tile. Write `info.<fact>` for a fact a run saved. |
| `runs` | How many runs back, instead of the dashboard's. |
| `current` | `false` also counts tries that broke and were run again (default: only the try that counts). |
| `public` | `false` keeps the tile off the public status page and shares. |

### Measures

`stat`, `leaderboard` columns, `scatter`'s `x` and `y` and `breakdown`'s `measure` take a measure:

| Measure | Is |
|---|---|
| `passrate` | Passed attempts out of passed, failed and broken ones. Higher is better. |
| `score`, `score.<criterion>` | The mean review score, of every scale criterion or one. Higher is better. |
| `metric.<name>` | The mean of a metric over the attempts (a `stat` takes `of`). Lower is better. |
| `flags`, `flags.<kind or name>` | Attempts with any flag, or with a flag of that kind or name. Lower is better. |
| `duration` | The mean time per attempt, in ms. Lower is better. |
| `runs`, `attempts` | How many. |

## Customize on the page

**Customize**, beside the range at the top of the dashboard, changes the dashboard on show without editing the pack: its audience (and the name, for one made on the page), the runs the tiles read, the filters, the groups and their titles, and the tiles. Drag a tile by its grip to move it (or focus the grip and use the arrow keys), pick its width, and open it for its fields: its name, from the names the pack's tests and latest runs offer (or one typed, for a name no run has recorded yet), its title, its kind's own fields, which tests and runs it reads, and whether shares show it. **Add a tile** picks a kind first.

**Save** keeps the change on the server, for everyone who opens the pack; the dashboard says it was changed on the page. The pack's own `dashboard` block stays as it is, and **Use the pack's** drops the change so the dashboard shows the pack's block again (or the default, for a pack without one). People with the viewer role see the dashboard but not Customize.

**+** beside Customize makes a **new dashboard** on the server: a name, who sees it, and what it starts from (empty, the default, or a copy of the one on show); it then opens in Customize. A dashboard made on the page is listed after the pack's own, can be renamed, and **Delete** in Customize removes it. A pack and its page have at most 10 dashboards together.

With [login](./safety) on, only admins change what strangers see: a public dashboard (making, changing or deleting one, or moving one to or from `public`), and, on a pack without one, the tiles marked public and the runs they read. Nobody can give a dashboard an audience above their own role. The **public** switch on a tile shows only on the dashboard whose public tiles the public sees. A user's change can add, edit and move private tiles; a tile a user adds starts private, and saving a change that adds, edits or removes a public tile, or changes the range, is refused (`public_tiles_admin_only`). **Use the pack's** is refused the same way when it would change the public tiles.

A change is kept as a `dashboard` block too, so the API takes the same thing: `POST /api/v1/packs/:id/dashboard` with `{ tiles }` or `{ groups }` saves one, and `DELETE` drops it. To keep a change for good, copy it into the pack.

## Keeping things out of shares

A tile with `public: false` stays on the pack's page only. A `share` block keeps a pack's outputs out of share links and the public status page, both from the run's own page and from the tiles:

```yaml
share:
  texts: false              # no h.text texts
  metrics: false            # no metrics
  reviews: false            # no review scores or notes
  outputs: [secret-report.md]   # never these texts or files
```
