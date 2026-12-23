# HTTP and WebSocket API

Everything the web page does goes through this API, so scripts and AI agents can do the same. All routes are under `http://127.0.0.1:7420/api/v1`.

- JSON in and out. Success is `{ "data": … }`. Failure is `{ "error": { "code", "message", "detail"? } }` with a snake_case `code` and a matching HTTP status.
- Input is checked against each action's schema (`GET /actions` lists them): a value that doesn't fit is 400 `invalid_input`, and so is a field the action doesn't take (`runs.start doesn't take the field "pauseOnBroke". It takes: …`), so a misspelled option isn't ignored without a word.
- Requests must pass the [request guard](../guide/safety#who-can-reach-the-server): a loopback `Host` with the server's port, and for changes no `Origin` header or the server's own (scripts and agents send none).
- With [login](../guide/safety#login) on, send an API token as `Authorization: Bearer <token>`; the web page uses its sign-in cookie. A call without them gets `401 sign_in_needed`, a call the role doesn't allow `403 not_allowed`. Each action lists its `access` level in `GET /actions`.
- Send `x-watchwright-client: <name>` to be named as who started a run (default `api`). With login on, the person's name comes first: `Dumi via Claude Code`.
- `GET /actions` lists every action with its JSON Schema input. The [CLI](./cli) builds its commands from the same list, and the [MCP server](./mcp) its tools.
- `/api/v1/mcp` is the MCP endpoint (streamable HTTP), for AI agents.

## Server

| Method and path | Does |
|---|---|
| `GET /health` | Whether the server is up, its version, its data folder, the loaded plugins with the newest store migration each one applied, `pages`: the web app pages the plugins bring (`{ plugin, name, title, path, icon, menu, order, words? }`, in menu order), which the web app builds its menu from, and `login: { on, user, setupNeeded }`. With login on and nobody signed in, only `name`, `version` and `login`. |
| `GET /actions` | Every action: `name`, `title`, `method`, `path`, JSON Schema `input`, `access` (who may call it with login on: `public`, `viewer`, `user` or `admin`), and where set `output` (the JSON Schema of its data), `agent` (`{ tool, say? }`: the MCP tool it is offered as, and a hint for agents) and `destructive: true` (it deletes data or stops the server). |
| `POST /stop` | Stops the server, as Ctrl+C in its terminal does. It answers `{ stopping: true }` first. Runs going at the time become `interrupted` and can be resumed after it starts again (by themselves with `runs.resumeOnStart`). 409 `cant_stop` for a server that wasn't started by the `watchwright` command. |
| `GET /updates` | This server's `version`, the newest on npm (`latest`, null until a check answered), `newer`, `checkedAt`, `error` (why the last check failed), `check` (the `updates.check` setting), `install` (`npm`, `docker`, `npx` or `other`), `canUpdate`, `how` (what to do, in words, when it can't update itself) and `last` (how the last update went: `{ from, to, ok, message, at }`). `?refresh=true` asks npm now. |
| `POST /updates` | Admin. Updates this server: answers `{ updating, from, to, log }`, stops, installs the version with npm and starts again with the same options ([Updating](../guide/updating)). `{ version?, now? }`: the version (default the newest), and `now: true` to update while runs go (they are interrupted). 409 `cant_update` (Docker, npx, a project's dependency, or a server not started by the `watchwright` command; `message` says how instead), `runs_going` (with `detail.runs`) or `up_to_date`. |

## Login

These work with [login](../guide/safety#login) on. With it off, the user routes still work (anyone who can reach the server is trusted), which is how to prepare accounts before turning it on.

| Method and path | Does |
|---|---|
| `GET /auth/me` | `{ on, user, setupNeeded }`: whether login is on, who is signed in (`{ id, name, displayName, role, hasPassword, signins, via, tokenId? }`, `signins` the [single sign-on links](../guide/single-sign-on#linking-to-an-account-you-already-have) as `{ id, source, name, createdAt, usedAt }`, `via` is `session` or `token`, and `tokenId` says which token a client called with), and `signin` (`{ oidc, passwords }`: the single sign-on button's name or null, and whether everyone may sign in with a password), and whether the first admin still has to be made. Anyone may call it. |
| `POST /auth/signin` `{ name, password }` | Signs in: sets the `ww_session` cookie (HttpOnly, SameSite=Lax, Secure on https, 30 days from the last use). 401 `wrong_sign_in`; 429 `too_many_tries` after five wrong tries for a name or an address within 15 minutes (the wait doubles from one second to a minute); 403 `passwords_off` for anyone but an admin when password sign-in is turned off. |
| `POST /auth/signout` | Ends this sign-in. |
| `POST /auth/setup` `{ code, name, password }` | Creates the first admin with the one-time code the server printed at start, and signs in. 409 `set_up` once there is a user. |
| `POST /auth/password` `{ current, password }` | Changes your own password. Your other sign-ins end; this one stays. |
| `GET /auth/users` | Every user (admin). |
| `POST /auth/users` `{ name, role, password?, displayName? }` | Adds a user (admin). Roles: `viewer` sees runs and results, `user` also starts runs, records, edits packs and reviews, `admin` also manages users, settings, secrets, sign-ins, alerts and the server. 409 `name_taken`, 400 `weak_password` (under 10 characters). |
| `POST /auth/users/:id` `{ role?, password?, disabled?, displayName?, groups? }` | Changes a user (admin). A new password or disabling ends their sign-ins. `groups` replaces the groups an admin set (for [pack access](../guide/safety#pack-access)); each user also lists `ssoGroups`, the ones their sign-in provider sent at their last sign-in. 409 `last_admin` for the only admin. |
| `DELETE /auth/users/:id` | Removes a user with their sign-ins and tokens (admin; waits for [approval](#approvals) from anything but the web page). |
| `POST /auth/users/:id/merge` `{ into }` | Merges the user into the account `into` (admin; waits for approval from anything but the web page): their single sign-on links and API tokens move over, then the user is removed. Answers `{ moved: { signins, tokens }, into }`. 409 `last_admin` when the only admin would merge into a non-admin. |
| `GET /auth/invites` | Invitations nobody has used yet (admin): `{ id, role, note, by, createdAt, expiresAt }`. |
| `POST /auth/invites` `{ role, days?, note? }` | Makes a one-time invitation (admin): `{ code, … }`, the only time the code is shown. The link to send is `<server>/#/invite?code=<code>`. `days` is 1 to 30 (7 by default); `note` says who it is for. |
| `DELETE /auth/invites/:id` | Takes an invitation back (admin). |
| `GET /auth/invite?code=` | What an invitation is for: `{ role, expiresAt }`. 404 `bad_invite` when it's used, expired or taken back. Anyone may call it. |
| `POST /auth/invite` `{ code, name, password }` | Makes the invited account with the invitation's role and signs in. 404 `bad_invite`, 409 `name_taken`, 400 `weak_password`, 429 `too_many_tries`. |
| `GET /auth/sso` | [Single sign-on](../guide/single-sign-on) settings (admin): `{ oidc: { on, name, issuer, clientId, hasSecret, scopes, groupsClaim }, header: { on, user, groups, from }, roles: [{ group, role }], otherRole, passwords }`. The client secret is never answered. |
| `POST /auth/sso` | Changes them (admin); fields left out stay. A `clientSecret` left out keeps the saved one. With OpenID Connect on, the provider must answer first: 400 `provider_unreachable`. |
| `GET /auth/oidc/start` `?link` | Sends the browser to the provider to sign in (the sign-in page's button). With `link`, from a browser signed in with the cookie: links the provider's sign-in to that account instead (Your account › Single sign-on). |
| `GET /auth/oidc/callback` | Where the provider sends it back: signs in and goes to `/#/`, or to `/#/signin?error=…`. When the provider's user name is an account here with a password, and the sign-in isn't linked yet, it goes to `/#/signin?link=1` with a `ww_link` cookie (10 minutes) instead. Linking from Your account goes back to `/#/account?section=sso-links`. |
| `GET /auth/link` | The sign-in waiting to be linked: `{ provider, name, account }`. 404 `link_expired`. Anyone may call it (it reads the `ww_link` cookie). |
| `POST /auth/link` `{ name, password }` | Links the waiting sign-in to the account with this name and password, and signs in. 401 `wrong_sign_in`, 429 `too_many_tries` (the same limits as signing in), 409 `not_linked`. |
| `POST /auth/link/new` | Makes a separate account for the waiting sign-in instead (named like `name-2`), and signs in. |
| `POST /auth/link/cancel` | Forgets the waiting sign-in. |
| `GET /auth/signins` | The single sign-on links of your account. |
| `DELETE /auth/signins/:id` | Unlinks one (yours; an admin may unlink anyone's). 409 `last_sign_in` when it is the account's only way in. |
| `GET /auth/tokens` `?all=true` | Your API tokens (`{ id, name, kind, createdAt, usedAt, expiresAt }`); an admin's `all` lists everyone's. |
| `POST /auth/tokens` `{ name, days? }` | Makes a token for the CLI, a script or an agent: `{ token, … }`, the only time the value is shown. `days` makes it expire. |
| `DELETE /auth/tokens/:id` | Removes a token. |

## Packs

| Method and path | Does |
|---|---|
| `GET /packs` | Every pack with its tests (each with its `file`, `line` (where a YAML test starts in its file; null for code), `description`, `inside` (a list, empty for top-level tests) and the `rubric` it is scored on), params, flag kinds, `tasks` (`[{ id, title, description, readOnly }]`, see [Setup, teardown and tasks](../guide/tasks)), `hooks` (`{ setup, teardown, afterTask }`: which run hooks it has), the pack's own `rubric`, run settings (`run`: `pauseOnBroken`, `pauseLimitMinutes`, `trace`, `video` (`always`, `problems` or `never`), `runVideo`, `followVideo`, `videoQuality` (the pack's own, or null for the server's setting), `videoFps` (the pack's own frame-rate cap, or null for the server's setting), defaults filled in) and load errors. |
| `POST /packs` `{ path }` | Adds a pack by its absolute folder (or pack file) path and loads it. Quotes around the path (Windows' "Copy as path"), `file://` addresses, `~` and either slash are accepted. A pack that doesn't load is still added, with its error. Adding the same folder again returns the pack already added. |
| `GET /packs/:id` | One pack. Every pack carries `path` (its pack file), `dir` (its folder) and `missing` (true when the pack file is gone). |
| `POST /packs/create` `{ path, name, baseURL, format? }` | Writes a starter pack into a folder, made when missing, and adds it: `pack.ts`, `tests/home.ts` and `README.md`, or with `format: "yaml"`, `pack.yaml`, `tests/home.yaml` and `README.md`. 201 with the pack. 400 `bad_starter` when the folder already has a pack or one of those files, or the address isn't `http(s)://`. |
| `POST /packs/:id/reload` | Builds it again now from its files (the refresh icon), and answers the pack. The server also builds a pack by itself when its files change, unless `packs.watch` is off. |
| `GET /packs/yaml-schema?kind=test\|pack` | The JSON Schema of [YAML test files](../guide/yaml-tests) (`test`, the default) or of `pack.yaml` (`pack`). |
| `POST /packs/check-yaml` `{ text, kind? }` | Checks YAML text without saving it: a test file (`kind: "test"`, the default) or `pack.yaml` (`"pack"`). Returns `{ problems }`, each with `message`, `line`, `col` and the `from` and `to` offsets of the part it is about, and for a test file `tests: [{ id, line, steps }]`. |
| `POST /packs/:id/convert` `{ file }` | Writes the YAML test file `file` (relative to the pack folder) as a TypeScript file beside it, and removes the YAML file once the pack loads with the new one. Returns `{ file, pack }`. 400 `bad_pack` when the YAML has problems, the `.ts` file exists, or the new file doesn't load (the YAML file is put back). |
| `POST /packs/:id/move` `{ path }` | Points a pack whose folder moved at its new folder. It keeps its id and runs. 400 `bad_pack` when the folder has no pack file or another pack already uses it. |
| `POST /packs/discover` `{ path, depth? }` | Finds pack files in a folder and up to `depth` (default 4, at most 8) levels below it, skipping `node_modules`, `dist`, `build` and hidden folders, and looking inside a pack only in its direct subfolders (packs that share its files). Returns `{ root, found: [{ dir, packFile, packId }], truncated }`; `packId` is set for packs already added. |
| `GET /packs/:id/download` | The pack's folder as a `.zip`, inside a folder of the same name. `node_modules`, `.git` and links are left out. When the pack's build imports files from outside its folder (and the server shows those folders), they come along: the zip then starts at the folder that holds them all, keeps their layout and is named `<that folder>-<pack folder>.zip`. 413 `too_big` over 200 MB or 5000 files. |
| `POST /packs/upload?name=&folder=&replace=` | Admins only. The body is a `.zip` (content type `application/zip`, at most 50 MB, at most 200 MB unpacked) of a pack's folder or of a folder holding packs and the files they share, as `download` makes it (a single folder around everything is dropped). It is unpacked into the new folder `folder/name` (`folder` defaults to where the folder browser starts), and every pack in it is added: the pack at its top and its direct subfolders that are packs, or, with no pack at the top, each pack folder in it. 201 with the first (shallowest) pack. 400 `bad_zip` for a file that isn't a zip or has paths outside its folder, 400 `no_pack_file`, 403 when `folder` is outside the folders the server shows, 409 `exists` when the folder is already there, with `detail: { dir, packs: [{ id, name, dir }], busy }` (the packs added from it, and why it can't be replaced now, or null). With `replace=1` the zip's files take the folder's place instead (files not in the zip are deleted, `node_modules` and `.git` stay) and the packs added from it keep their ids and runs; 409 `pack_busy` while a run of one of them is going on. 413 `too_big`. |
| `DELETE /packs/:id?deleteFiles=&nested=&leftover=` | Admins only. Forgets the pack. Its past runs stay; adding its folder again later gives it the same id, so they're its runs again. Its files stay too, unless `deleteFiles=true` (admins only): then its folder is deleted, and the answer is `{ removed, deleted }` with the folder. With `nested=true` the packs added from folders inside it are removed with it (`alsoRemoved` lists their ids); without it that's 409 `folder_shared`. With `leftover=true` the folder an upload left around the pack (`leftover` in the remove plan) is deleted instead, with the files the packs in it shared; 409 when there is none. 409 `pack_busy` while a run of it (or of a pack removed with it) is going on, 403 for a folder that holds one of the server's places or its data. |
| `GET /packs/:id/remove-plan` | Admins only. What deleting the pack's files would take with it: `{ dir, nested: [{ id, name, dir }], leftover: { dir } \| null }`. `nested` are the added packs inside its folder. `leftover` is the highest folder above the pack's, below one of the server's folders (`WATCHWRIGHT_FOLDERS`), that holds no other added pack: the folder a zip of several packs and their shared files unpacked into. It is null on a server that shows every folder. |
| `DELETE /packs/folder?path=` | Admins only. Deletes a folder no added pack uses, with every file in it: a pack never added, one a removed pack left behind, or the shared files an upload left. On a server with `WATCHWRIGHT_FOLDERS` any folder inside those may go; on one that shows every folder, only a folder with a pack file in it or in the 4 levels below. 409 `folder_shared` when an added pack lives in it, 403 for a folder outside the shown ones, one that holds the server's places or its data, or (without `WATCHWRIGHT_FOLDERS`) one with no pack file. `{ deleted }`. |
| `GET /packs/:id/state` | The values the pack keeps between runs and tasks ([pack state](../guide/tasks#pack-state)): `[{ key, value, updatedAt }]`, secrets masked. |
| `DELETE /packs/:id/state/:key` | Deletes one of them (404 when there's none). |
| `GET /packs/access` | Every pack kept to chosen people, by pack id (admins only). Packs open to everyone are left out. |
| `GET /packs/:id/access` | Who sees the pack (admins only): `{ mode: "everyone" }`, or `{ mode: "chosen", people, groups, updatedBy, updatedAt }`. See [Pack access](../guide/safety#pack-access). |
| `POST /packs/:id/access` `{ mode, people?, groups? }` | Opens the pack to everyone signed in (`mode: "everyone"`), or keeps it to chosen people (user ids) and groups (`"chosen"`); admins always see it. Admins only. Emits `pack.access_changed`. |

With login on, a pack an admin kept to chosen people is left out of every list for everyone else, and every call that names it, or something in it (a run, a file, a schedule, a proposal…), answers 404 `not_found` as if it didn't exist. `GET /events` and the live WebSocket leave out its events.

## Editing files

The files of a pack's folder, as the [editor](../guide/editing) uses them. `path` is relative to the pack folder, with `/` between folders. A path outside the folder (`..`, an absolute path, a link that leads out) or inside `node_modules`, `.git`, `dist` and other build or tool folders is 400 `bad_path`. Only text files up to 1 MB are read or written: 400 `not_text` for others, 413 `too_big` over the size.

Every change returns the pack's state after it loads again, `pack: { status, error, problems }`, and adds an `editor.file_changed` event `{ packId, action, path }` (`action` is `save`, `create`, `rename` with `from`, or `delete`).

| Method and path | Does |
|---|---|
| `GET /packs/:id/files` | The pack's files: `{ files: [{ path, kind, size, big }], truncated }`, folders first. `kind` is `code`, `yaml`, `json`, `markdown` or `text`; `big` means too big to open. At most 2000 files. |
| `GET /packs/:id/file?path=` | One file: `{ path, kind, text, stamp }`. `stamp` names this version of the file. |
| `POST /packs/:id/file` `{ path, text, stamp? }` | Saves a file, written whole or not at all. With `stamp`, 409 `stale` when the file changed since that version, with the file on disk in `detail: { text, stamp }`; leave `stamp` out to overwrite. Returns `{ file: { path, stamp }, pack }`. |
| `POST /packs/:id/files` `{ path, text? }` | Makes a new file and its folders. 201 with `{ file, pack }`, 409 `exists` when it's already there. |
| `POST /packs/:id/file/rename` `{ from, to }` | Renames or moves a file inside the pack folder. Returns `{ from, to, pack }`; 409 `exists` when `to` is taken. |
| `DELETE /packs/:id/file?path=` | Deletes a file. Returns `{ deleted, pack }`. |
| `GET /packs/:id/image?path=` | An image file from the pack folder (`.png`, `.jpg`, `.gif`, `.webp`, `.avif`, `.svg`, `.bmp`, `.ico`, up to 20 MB), sent as the image itself, not JSON, for Markdown previews. The same path rules apply; other files are 400 `not_text`. SVG is sent with a sandboxing `Content-Security-Policy`, so its scripts never run. |

With [login](../guide/safety#login) on, saving, making, renaming and deleting a code file (`.ts`, `.js` and the like, `package.json`, `tsconfig.json`) needs the admin role; anyone else gets 403 `code_admin_only` and proposes the change instead.

### Proposed changes

| Method and path | Does |
|---|---|
| `POST /packs/:id/proposals` `{ note?, files: [{ path, text? \| delete: true, stamp? }] }` | Proposes a change for an admin to review. Each file keeps the text it is based on (the file on disk now). With `stamp` (empty for a file that didn't exist), 409 `stale` when the file changed since. 201 with the proposal. |
| `GET /proposals?pack=&status=` | Proposed changes, newest first: `{ proposals, waiting }`. `status` is `waiting`, `applied`, `declined` or `withdrawn`. |
| `GET /proposals/:id` | One, with `files: [{ path, base, text, current, changedSince }]`: `base` is what it was based on (null for a new file), `text` the proposed text (null to delete), `current` the file now. |
| `POST /proposals/:id` `{ note?, files? }` | Changes a waiting proposal; only its author or an admin. |
| `DELETE /proposals/:id` | Withdraws a waiting proposal; only its author or an admin. |
| `POST /proposals/:id/apply` `{ reply?, force? }` | Admin: writes the files and rebuilds the pack. 409 `stale` with `detail: { paths }` when a file changed since it was proposed, unless `force`. Returns `{ proposal, pack }`. |
| `POST /proposals/:id/decline` `{ reply? }` | Admin: declines it, with a reply for its author. |

Each step adds an event: `proposal.created`, `proposal.updated`, `proposal.applied`, `proposal.declined` or `proposal.withdrawn`, with `{ proposalId, packId, packName, by, note, paths }`.

## Recording

[Recording](../guide/recording) opens a browser for a pack and turns what is done on its page into YAML steps. A recording has an 8-character id. Its events carry that id as `runId`, and its screencast goes through the [live WebSocket](#live-websocket) the same way, so a viewer subscribes to a recording as to a run. A recording holds its pack's site: runs of the site wait for it, and it waits (status `waiting`) for a run of the site to end. It ends by itself after 30 minutes without input (15 minutes without a call when an agent started it).

A recording's state is `{ id, packId, testId, status, message, window, viewport, pages, activePage, steps, startedBy }`. `startedBy` is `web` for the person, else the client that started it (an agent's name). `status` is `waiting`, `starting`, `replaying` (running the steps before the cursor), `recording` or `ended`. Each step is `{ id, name, args, targets, spot }`: `args` are the YAML step's fields, `targets` every target that picks out the same element (the one in use first), and `spot` where a click landed inside the element, for `position`.

| Method and path | Does |
|---|---|
| `GET /record` | `{ canWindow, recordings }`. `canWindow` says whether this machine has a screen for `window: true`. |
| `POST /record` `{ packId, testId?, replay?, line?, url?, params?, window?, signIn? }` | Starts a recording (201, its state). It starts with the site's saved sign-in when `signIn` (default: the pack's `site.signIn`) asks for one and one is saved. With `testId`, the pack's `beforeEach` runs first; with `replay`, also that YAML test's first `replay` steps; with `line`, also that code test's code up to that line (it stops at the first Playwright call below it). `url` is where to open (the site's base URL by default), `params` the parameter values for those steps. 400 `bad_test`, `bad_params`, `no_window`. |
| `GET /record/:id` | The recording's state. |
| `POST /record/:id/input` `{ type, … }` | Input for the active page, in page pixels: `click`, `dblclick`, `down`, `up` (`x`, `y`, `button?`, `clickCount?`), `move` (`x`, `y`), `wheel` (`x`, `y`, `deltaX`, `deltaY`), `key` (`key` in Playwright's form, `Shift+Tab`), `text` (`text`, typed into the focused field), `goto` (`url`), `back`, `reload`. A `move`, `up` or `wheel` answers with `hover`: the element now under the pointer (`box` in page pixels, `tag`, and its best `target`, not checked on the page), or null. 409 `not_recording` before recording starts or after it ends. |
| `POST /record/:id/pick` `{ x, y }` | The element at a point: `{ info, targets, groups }`. `info` has its `tag`, `text`, `value` and `checked`; `targets` pick out only it, best first; `groups` are targets it shares with elements like it, with their `count`. 404 `nothing_there`. |
| `POST /record/:id/page` `{ pageId }` | Makes one of `pages` the active page. |
| `POST /record/:id/steps` `{ name, args?, targets?, index? }` | Adds a step (201), at the end or at `index`. `targets` are other targets to offer for it. 400 `bad_step`. |
| `POST /record/:id/steps/:step` `{ name?, args? }` | Changes a step. A new `args.target` is added to its `targets`. |
| `DELETE /record/:id/steps/:step` | Removes a step. |
| `GET /record/:id/look?shot=` | The active page as an agent reads it: `{ url, title, snapshot, shot? }`. `snapshot` is Playwright's aria snapshot for AI, where elements carry refs (`[ref=e4]`); `shot` (with `shot=true`) is a JPEG of the viewport, `{ mimeType, encoding: "base64", data }`. |
| `POST /record/:id/do` `{ steps, shot? }` | Runs [YAML steps](./yaml-steps), written as JSON, on the active page one at a time and stops at the first that fails. A target may be `{ "ref": "e4" }` from the last look: it is swapped for the element's best target before the step runs. Each step that ran joins the steps. Answers `{ steps: [{ index, ok, step?, error? }], look }`. |
| `POST /record/:id/sign-in` | Saves the recording browser's cookies and local storage as its site's sign-in, replacing the one saved before: `{ siteKey }`. From anything but the web page it waits for approval. |
| `POST /record/:id/stop` | Ends the recording and closes its browser. Returns the state with the steps, and `yaml`: the steps as the list a test's `steps:` takes. |

Events: `record.started`, `record.status` `{ status, message }`, `record.replay-step` `{ title }`, `record.agent-step` `{ title }` (a step of `do` running), `record.step` `{ step, index }`, `record.step-updated` `{ step }`, `record.step-removed` `{ id }`, `record.ended` `{ message, steps }` (`steps` is how many), and the `page.*` events of its pages.

## Settings

Preferences kept by the server. Plugins declare them, each with a scope: a `server` setting has one value for everyone (the web app's Admin page edits it), and a `user` setting is each person's own (their Settings page), falling back to the server value, then the default. With login off there is one person, so their values are the server's. The look and mode stay in each browser.

| Method and path | Does |
|---|---|
| `GET /settings` | `{ values, server, definitions }`: `values` is every setting as it applies to you (your own value of a `user` setting when you set one), `server` the server-wide values, and each definition has `key`, `title`, the JSON Schema of its value, its `default` and its `scope`. |
| `POST /settings` `{ values }` | Admins: changes server-wide values (for a `user` setting, the default for people who haven't set theirs), all or none; `null` puts one back to its default. Returns `{ values, server }`. 400 `unknown_setting` or `invalid_setting`. |
| `POST /settings/mine` `{ values }` | Changes your own values of `user` settings, all or none; `null` goes back to the server value. Any role. Returns `{ values, server }`. 403 `server_setting` for a `server` setting. |

The settings so far:

- `settings.editor` (user): the editor that file links open in (`vscode`, `cursor`, `windsurf`, `idea`, `webstorm` or `none`; default `vscode`).
- `runs.newRunFrom` (user): what the New run page fills in when it opens: `latest` (the pack's latest run, the default) or `defaults` (the pack's defaults).
- `packs.watch`: every two seconds, build packs again whose files changed outside Watchwright (default true). The rebuild's `pack.loaded` or `pack.reload_failed` event carries `by: "files"`.
- `runs.resumeOnStart`: when the server starts, resume the runs its last stop (or a crash) interrupted, where they were (default false: they wait for `POST /runs/:id/resume`).
- `runs.storageWarnGB`: free space (GB) on the drive with the data folder below which a run warns (default 5).
- `runs.storageStopGB`: free space (GB) below which a run records no more videos; it goes on without them (default 1).
- `runs.videoFps`: at most this many frames a second in videos of runs that start from now: `0` (default, every frame the browser sends), `60`, `30`, `15` or `10`. A pack's `run.videoFps` and a run's `videoFps` (any from 0 to 120) go over it.
- `runs.videoQuality`: how sharp videos of runs that start from now are and how much room they take: `high` (sharp text at up to 30 frames a second, for videos people watch; never compressed later), `full` (default, what Playwright records), `compact` (the same size and frame rate at a constant quality, about 80% smaller) or `small` (3/4 of the size and 10 frames a second, about 94% smaller). At any quality but `full` (and at `full` in Firefox), Watchwright records every attempt video itself from the screencast frames and encodes it after the attempt (see [How attempt videos are made](../guide/test-packs#how-attempt-videos-are-made)).
- `runs.videoEncoder`: who encodes those videos: `auto` (default: the graphics card, AV1, when a full ffmpeg on the machine can use it, else the CPU) or `cpu` (always Playwright's ffmpeg on the CPU).
- `updates.check`: whether the server asks npm for a newer Watchwright twice a day (default true; see [Updating](../guide/updating)).
- `runs.keepDays`, `runs.keepPerPack`: cleanup keeps ended runs younger than this many days, and each pack's newest this many runs (both 0, the default, keep every run). A run either rule keeps stays; a labeled run and a run that is going always do. Once a rule is set, a sweep deletes the rest once a day.

## Secrets and sign-ins

Secrets are passwords and tokens tests read as `${secret.NAME}` or `h.secret("NAME")`; see [Secrets](../guide/yaml-tests#secrets). Saved sign-ins are one browser storage state (cookies and local storage) per site key, for runs that start signed in; see [Saved sign-ins](../guide/yaml-tests#saved-sign-ins). Both are kept in the data folder, not encrypted, and changing them from anything but the web page waits for approval.

| Method and path | Does |
|---|---|
| `GET /secrets` | `[{ name, length, setAt }]`, never values. |
| `POST /secrets` `{ name, value }` | Sets a secret, or a new value for one (201, `{ name, length, setAt }`). A name is letters, digits and `_`, starting with a letter or `_`. |
| `DELETE /secrets/:name` | Deletes a secret. 404 `not_found`. |
| `GET /signins` | `[{ siteKey, savedAt, source, cookies, origins }]`: when each was saved, from where (`record`, or `run <id>`), how many cookies and which sites' local storage it holds. |
| `DELETE /signins/:siteKey` | Deletes a saved sign-in. 404 `not_found`. |

Events: `signin.saved` `{ siteKey }`, on the run or recording that saved it.

## Schedules

Runs that start by themselves; see [Schedules](../guide/schedules). A due schedule starts its run like `POST /runs`, with `startedBy` `schedule:<name>`. Creating, changing, resuming and deleting a schedule, and start at sign-in, wait for approval from anything but the web page.

| Method and path | Does |
|---|---|
| `GET /schedules` | The schedules, by name: `{ id, name, packId, when, says, run, missed, enabled, nextAt, lastDueAt, lastRunId, lastRun, createdAt, updatedAt }`. `says` is `when` in words ("Every day at 02:00 (UTC)"); `lastRun` is `{ id, status, createdAt, finishedAt, counts }` or null. |
| `GET /schedules/:id` | One schedule, with `runs`: `[{ runId, dueAt, startedAt, run }]`, newest first. 404 `not_found`. |
| `POST /schedules` `{ name, packId, when, run?, missed?, enabled? }` | Creates a schedule (201). `when` is `{ every }` (`15m`, `2h`, `1d`) or `{ cron, timezone? }` (five fields; the time zone defaults to the machine's); 400 `bad_when` otherwise, or when it would run more than once a minute. `run` is what `POST /runs` takes, without `packId`; 400 `bad_run` when that run wouldn't start (an unknown test or preset). `missed` is `once` (default) or `skip`. 409 `name_taken`. |
| `POST /schedules/:id` | Changes any of `name`, `packId`, `when`, `run`, `missed`, `enabled`. A new `when` counts from now. |
| `DELETE /schedules/:id` | Deletes a schedule; the runs it started stay. |
| `POST /schedules/:id/run` | Starts the schedule's run now (201, `{ runId }`); its next time stays. |
| `POST /schedules/:id/pause` | Pauses it: `enabled` false, no `nextAt`. |
| `POST /schedules/:id/resume` | Resumes it from its next time. |
| `GET /startup` | Start at sign-in: `{ supported, enabled, other, file, command }`. `supported` is true on Windows, where the server writes `file`; `enabled` is true when the file starts this server, `other` when it starts another one on this computer (another port or data folder); `command` starts this server with its port and data folder. |
| `POST /startup` `{ enabled }` | Turns start at sign-in on or off (Windows). Turning it off leaves another server's file alone. 400 `not_supported` elsewhere. |

Events: `schedule.created`, `schedule.updated`, `schedule.deleted`, `schedule.fired` (with `runId` and `why`: `due`, `missed` or `now`), `schedule.skipped` (its last run was still going), `schedule.missed` (a time passed while the server was off, with the `policy` used) and `schedule.failed` (the run didn't start, with `message`).

## Alerts

Messages to ntfy, Discord, Slack or a webhook when runs end a certain way; see [Alerts](../guide/alerts). Adding, changing and deleting channels and rules wait for approval from anything but the web page.

| Method and path | Does |
|---|---|
| `GET /alerts/channels` | `[{ id, name, type, url, hasToken, createdAt, updatedAt }]`. `url` is only the site (`https://ntfy.sh/…`), or a `${secret.NAME}` reference as written; tokens are never answered. |
| `POST /alerts/channels` `{ name, type, url, token? }` | Adds a channel (201). `type` is `ntfy`, `discord`, `slack` or `webhook`. `url` and `token` may be `${secret.NAME}`. 400 `bad_url`, 409 `name_taken`. |
| `POST /alerts/channels/:id` | Changes any of `name`, `type`, `url`, `token`. A missing `url` or `token` keeps the saved one; an empty `token` removes it. |
| `DELETE /alerts/channels/:id` | Deletes a channel and takes it out of every rule. |
| `POST /alerts/channels/:id/test` | Sends a test message now: `{ sent: true }`, or 502 `send_failed` with the reason. |
| `GET /alerts/rules` | `[{ id, name, triggers, packs, schedules, channels, onlyOnChange, enabled, createdAt, updatedAt }]`. |
| `POST /alerts/rules` `{ name, triggers, channels, packs?, schedules?, onlyOnChange?, enabled? }` | Adds a rule (201). `triggers` are `failed`, `broken`, `stopped`, `passed`, `failed_to_start`, `recovered` (passes again), `test_broken`, `schedule_missed`, `approval`, `storage_low` and `interrupted` (a run the server's stop or a crash interrupted, sent when it starts again, or one an error interrupted, sent at once). `packs` and `schedules` are ids; both empty covers everything. `onlyOnChange` defaults to true. |
| `POST /alerts/rules/:id` | Changes any of the rule's fields. |
| `DELETE /alerts/rules/:id` | Deletes a rule. |
| `GET /alerts/log?limit=` | What was sent lately, newest first (default 50, at most 500): `{ id, at, ruleId, ruleName, channelId, channelName, trigger, title, runId, status, tries, error }`. `status` is `sending`, `sent` or `failed`. |

Events: `alert.sent` and `alert.failed` (`{ rule, channel, trigger, title, tries, error? }`, on the run when there is one), `alert.channel_changed` and `alert.rule_changed` (`{ id, name, change }`).

## Folders

A web page can't learn a folder's path from the browser, so the server lists folders on its machine for the web app's folder browser. It lists folder names and the marker files plugins ask about (a pack file), never other files or what's in them. With login on, only admins browse, forget and open folders; for everyone else `GET /folders/places` answers only `home`, `roots` and `sep`, with no recent folders and `canOpen: false`.

| Route | Does |
|---|---|
| `GET /folders?path=…&hidden=` | The folders inside a folder: `{ path, parent, sep, marks, folders: [{ name, path, marks }], truncated }`. `marks` says which markers a folder has, such as `{ "pack": "pack.ts" }`. Hidden and system folders and `node_modules` are left out unless `hidden=true`. At most 1000 folders. 404 `not_found`, 400 `not_a_folder` or `bad_path` (a relative path). |
| `GET /folders/places` | Where to start: `home`, `roots` (the drives on Windows, `/` elsewhere) and `recent`, the last ten folders packs were added or moved from (`{ path, usedAt, exists }`). |
| `DELETE /folders/recent?path=` | Forgets one recent folder, or all of them without `path`. |
| `POST /folders/open` `{ path }` | Shows a folder in Explorer, Finder or the desktop's file manager. Only pack folders (and the folders inside them) and the data folder; 403 `not_allowed` for anything else. |

## Runners

[Runners](../guide/self-hosting#runners) let runs reach sites only another machine can reach.

| Method and path | Does |
|---|---|
| `GET /runners` | `[{ id, name, allow, online, connectedAt, streams, lastSeen, pairedAt, version, platform, service, createdBy, createdAt }]`. `allow` is what the runner said it may open when it last connected (else the list it was added with); `streams` the connections going through it now. `service` is how it was started: `windows`, `systemd` or `launchd` (it starts by itself), `background`, `none` (a terminal), or `null` before it connected. |
| `POST /runners` `{ name, allow?, server? }` | Admins only. Adds a runner (201): `{ runner, code, expiresAt, minutes, command, installCommand }`. `allow` is `loopback`, `host:port` or `host:*`, comma-separated (default `loopback`). `command` is the line to run on that machine in a terminal, `installCommand` the one that sets it up to start by itself; `server` is the address it uses there (default: the first `--public-url`). 409 `exists` for a name in use (names compare without case). |
| `POST /runners/:id/pair-code` `{ server? }` | Admins only. A new pair code for the runner, same shape. Its token keeps working until the code is used. |
| `DELETE /runners/:id` | Admins only. Removes the runner: it disconnects and its token stops working. A connected runner is told first and given three seconds to remove itself from its machine. Answers `{ removed, online, cleaned, uninstallCommand }`: `cleaned` when it said it did, `uninstallCommand` what to run on that machine otherwise. From anything but the web page it waits for approval. |
| `POST /runners/pair` `{ code }` | Public, for `watchwright runner --pair`: trades a pair code (once, within 15 minutes) for `{ id, name, allow, token }`. 404 `bad_code`; 20 tries a minute per address. |
| `GET /runners/connect` | Public WebSocket for the runner. Its first message is `{ "type": "auth", "token", "version", "allow", "platform", "service"? }`; the server answers `hello` or `refused` (with `reason: "unknown_token"` when the token doesn't work, so the runner cleans up). A removed runner gets `removed` and answers `cleaned`. After that, binary frames carry the connections (`packages/watchwright/src/plugins/runners/protocol.ts`). |

Events: `runner.connected` `{ id, name, version }` and `runner.disconnected` `{ id, name }`.

## Runs

| Method and path | Does |
|---|---|
| `GET /runs?limit=&pack=&status=&kind=&before=&q=` | Runs, newest first, with counts. `pack` keeps one pack's runs, `status` a comma-separated list of statuses (`finished,stopped`), `kind` a comma-separated list of job kinds (`test`, `task`). `q` searches: each word must appear in the run's id, label, pack name, values, facts or status, and a `name=value` word matches a value exactly (`lang=de`). For the next page, pass the `createdAt` of the last run as `before`. Each run has `sizeBytes`: what its folder takes on the drive (results, screenshots, videos, traces), measured once it ends and every minute while it goes; `null` until measured. Runs from before sizes were kept are measured in the background after a start. |
| `GET /storage` | What runs take on the drive: `{ dataDir, freeBytes, totalBytes, runs, runsBytes, unmeasured, largest, limits }`. `freeBytes` and `totalBytes` are the data folder's drive (null when the system can't say), `largest` the ten runs that take the most room, `limits` the `warnBelowGB` and `stopBelowGB` settings. |
| `GET /storage/cleanup` | What cleanup would delete now under `runs.keepDays` and `runs.keepPerPack`: `{ rules, runs, bytes, unmeasured }`, the runs oldest first, `bytes` the room the measured ones take. |
| `POST /storage/cleanup` | Deletes those runs now, as `DELETE /runs/:id` does, and answers the same shape with what it deleted. From anything but the web page it waits for approval. |
| `GET /storage/videos` | The videos ended runs kept: `{ quality, ffmpeg, videos, bytes, toCompress, toCompressBytes, job, finishing, ffmpegFetch }`. `ffmpegFetch` is Get ffmpeg: `{ supported, bytes, installed, state, done, total, error }` (`supported` when there is a build for this machine, `installed` when one was fetched, `state` `idle`, `downloading` or `failed`). `finishing` is who encodes attempt videos after their attempts and how many wait: `{ encoder, gpu, note, pending }` (`encoder` as the Videos section names it, `note` why the graphics card isn't used when it isn't). `quality` is `runs.videoQuality`, `toCompress` the videos bigger than that quality makes them (each video Watchwright writes says its quality in its title; one without is `full`), `job` the compress job going or the last one: `{ state, quality, total, done, kept, failed, beforeBytes, afterBytes, startedAt, finishedAt, reason, by }`, `state` one of `running`, `done`, `stopped`, `failed`. |
| `POST /storage/videos/compress` | Admin. Starts encoding those videos again at `runs.videoQuality`, in the background, one at a time on one core, oldest run first, and answers the job. A file is replaced only when the new one is smaller. It refuses while a run is going or attempt videos are still being encoded (409 `run_going`), leaves AV1 videos (encoded on the graphics card) alone, at `full` quality (`quality_full`) and without Playwright's ffmpeg (`no_ffmpeg`), and stops by itself when a run starts. From anything but the web page it waits for approval. |
| `POST /storage/videos/compress/stop` | Admin. Stops the compress job; the video it was on stays as it was. Answers the job. |
| `POST /storage/videos/ffmpeg` | Admin. Get ffmpeg: downloads a full ffmpeg (the [BtbN build](https://github.com/BtbN/FFmpeg-Builds) of the ffmpeg release, Windows x64 and Linux x64/arm64) into `tools/ffmpeg` in the data folder, in the background, checks it against the release's published SHA-256, and asks again who encodes videos, so the graphics card is used without a restart. Answers `ffmpegFetch`; 409 `conflict` on a machine with no build. From anything but the web page it waits for approval. |
| `POST /storage/videos/ffmpeg/stop` | Admin. Stops the download. |
| `POST /storage/videos/ffmpeg/remove` | Admin. Removes the fetched ffmpeg (409 while videos are being encoded). From anything but the web page it waits for approval. |
| `POST /runs` `{ packId, tests?, params?, pauseOnBroken?, pauseLimitMinutes?, attempts?, trace?, video?, runVideo?, followVideo?, videoQuality?, videoFps?, signIn?, network?, label?, preset?, kind? }` | Queues a run. `kind` is the job kind (default `test`; `GET /kinds` lists the loaded ones, and an unknown kind is a 400 `bad_input`). With `kind: "task"`, `tests` names one of the pack's [tasks](../guide/tasks), and the run is labelled `Task: <title>` unless `label` says otherwise; it may start while the site's run is paused. `tests` defaults to all; tests they need, and parents and children, join by themselves. `attempts` gives every test the same number of attempts instead of its own `runs`; `trace` (`problems`, `always`, `never`), `video` (`always`, `problems`, `never`; `true` and `false` mean always and never) `runVideo` (one video of the whole run), `followVideo` (one video per attempt, of the page the live view follows across tabs and popups) and `videoQuality` (`high`, `full`, `compact` or `small`, over the pack's and the server's), `videoFps` (at most this many frames a second, 0 to 120, 0 for every frame, over the pack's and the server's) override the pack's settings for this run, and `signIn` starts it with (or without) the site's [saved sign-in](#secrets-and-sign-ins) instead of the pack's `site.signIn`; a run that should start signed in with none saved fails to start. `network` is `server` or a [runner](#runners)'s name, instead of the pack's `site.network`; a run whose runner is unknown or offline fails to start. `label` names the run (up to 120 characters). `preset` starts from the pack's preset with that name; the other fields given override it (404 when the pack has no such preset). |
| `GET /kinds` | The job kinds the server has loaded, `[{ name, labels }]`. `labels` maps an outcome to the word the kind shows for it (an extraction could show `done` for `passed`); the outcome stays the value in every result. Runs and attempts carry their `kind`. |
| `POST /runs/:id/again` | Queues a new run with the run's pack, tests, values, options and label (201). Queue edits made during the run aren't copied. |
| `POST /runs/:id/label` `{ label }` | Names a run; an empty label takes the name away. Runs carry `label` (empty when none). |
| `POST /runs/preview` (same body) | Plans the run without starting it: `plan` (every attempt in order), `attempts`, the resolved `params`, and `joined`: tests that run although they weren't chosen, with the reason (`needed`, `parent`, `inside`) and the tests that brought them in. |
| `GET /runs/:id?history=` | The run, its plan (every planned attempt with its status), current attempts, and `live` (state, current test and step, pages, `settings`: the settings in effect, which `POST /runs/:id/settings` changes, and `storageLow`: `{ freeBytes, videosOff }` once the drive ran low during the run) while it runs, and `runVideos`: the run's videos of the whole run (`{ path, url, size }`, in parts: `run-video.webm`, `run-video-2.webm`, …). `info` holds the facts the run saved with `info(key, value)`. `history=true` adds earlier tries of retried attempts. |
| `GET /runs/:id/attempts/:attemptId` | One attempt's result document (`schemaVersion: 1`): status, error, flags, metrics, notes, kept texts, log, `steps` (`{ title, depth, startedAt, finishedAt, status }` for each `h.step`), artifacts with URLs. Shots from one `h.scrollShots` call carry the call's name as `set`. |
| `GET /runs/stats?days=&pack=&tz=&until=` | Runs at a glance: `days` (one entry per day, oldest first, `days` of them, default 14, at most 90) with `{ date, runs, passed, failed, broken, skipped, stopped, medianMs }`, and the same totals for the period (`current`) and the `days` days before it (`previous`). Runs count on the day they were made, attempts on the day they started; only top-level attempts that finished count, and `medianMs` is the median time of the passed and failed ones. `tz` is the caller's `Date.getTimezoneOffset()` (minutes behind UTC), so days are the caller's calendar days; `until` (YYYY-MM-DD) is the last day, today by default. `pack` keeps one pack's runs. |
| `GET /packs/:id/history?limit=` | Each test's last `limit` (default 20, at most 100) finished attempts across the pack's runs, oldest first, keyed by test id: `{ attemptId, runId, runLabel, number, try, status, startedAt, durationMs, params }`. Only the try that counts is listed; `try` above 1 means it was run again after it broke. `{}` for a pack with no runs. |
| `DELETE /runs/:id` | Deletes a run that isn't queued or going, with its attempts, its folder in the data folder and its events; a `run.deleted` event says it went. From anything but the web page it waits for approval. |
| `GET /runs/:id/summary` | A run in brief, for agents and scripts: `{ id, label, pack: { id, name }, status, startedBy, page, live, counts, pending, attempts, error }`. `page` is the run's page in the web app (`/#/runs/<id>`); `live` is `{ state, pauseReason, pausedBy, deadline, stopping, testId, step }` while it runs; `counts` leaves out zeros; each attempt is `{ id, testId, title, number, try, parentId, status, error, robot, findings, durationMs }`, with the error's kind and first line and how many robot and finding flags it has. |
| `GET /runs/:id/wait?after=&timeout=` | Waits until the run ends or pauses, at most `timeout` seconds (default 60, at most 110). Returns `{ reason, cursor, happened, run }`: `reason` is `ended`, `paused`, `timeout` or `gone` (the caller went away); `run` is the summary; `happened` lists what happened since `after` (or since the call): runs starting, pausing (`reason`, `testId`, `by`), resuming, stopping and finishing, and each attempt finishing (`testId`, `number`, `status`, `error`, `flags`). Pass `cursor` as `after` to the next wait. Without `after` a paused run answers at once; with it, only a pause after that cursor does, so a caller isn't answered again while a person keeps the run paused. |
| `POST /runs/:id/control` `{ do }` | One door for `pause`, `resume`, `retry`, `skip`, `stop` (after this test) and `stop-now`. Returns the summary. |
| `GET /runs/:id/file?path=` | One of the run's files by its `path` from a result document: `{ path, url, mimeType, size, width?, height?, encoding, data, note? }`. PNG and JPEG images come as base64 with their size in pixels, text and JSON files as `utf8`. An image over 5 MB or with a side over 8000 px, a text over 1 MB, and other files come without `data`, with a `note` and the `url` to fetch them. 404 for a path outside the run's folder. |
| `POST /runs/:id/pause` | Pauses at the next step. The run's `live.pausedBy` and the `run.paused` event's `by` name who asked. |
| `POST /runs/:id/resume` | Resumes a manual pause. For an `interrupted`, `stopped` or `failed_to_start` run, queues it to continue: passed, failed and skipped attempts are kept, the rest run. While a [task](../guide/tasks#when-a-task-starts) uses the site of a paused run, it's a 409 `site_busy` naming the task. |
| `POST /runs/:id/retry`, `/skip` | Answers a pause on a broken attempt (409 `site_busy` while a task uses the site). |
| `POST /runs/:id/stop` `{ when: "after" \| "now" }` | `after` finishes the current test first; `now` ends at once and files the current attempt as `stopped`. A queued run is cancelled. |
| `POST /runs/:id/settings` `{ pauseOnBroken?, pauseLimitMinutes?, testTimeoutMinutes?, trace?, video?, runVideo? }` | Changes the settings of a run that is going or queued. They are kept with the run (a resume keeps them) and apply from the next attempt. A new `pauseLimitMinutes` also applies at once to a broken pause that is going, counted from when the pause began, so a limit already past skips the attempt now. `testTimeoutMinutes` is a time limit for every attempt, over the tests' and the pack's own; it applies to the attempt that is running too, and `0` goes back to each test's limit. `runVideo` starts or ends the run video at once; turned on again, it goes on in a new part. Announced as `run.settings` (`changed`, `by`, `settings`, and the new `deadline` when a pause got one). 400 when no setting is named; 409 for a run that has ended or is still setting up. |
| `POST /runs/:id/queue/skip` `{ testId, number?, undo? }` | Skips attempt `number` (default 1) of a test that hasn't started yet; `undo: true` takes the skip back. A skipped attempt is filed as `skipped` when its turn comes. The plan marks it with `skip: true`. |
| `POST /runs/:id/queue/move` `{ testId, direction: "up" \| "down" }` | Moves a test that hasn't started one place up or down, past the next test that hasn't started. Refused (400) when a test would run before a test it needs. Children move with their parent. |
| `POST /runs/:id/queue/add` `{ tests }` | Adds tests to a run that is going. They go at the end of the queue in the pack's order, with the tests they need that the run doesn't have yet. The pack is read again first, so a test written since the run started can be added. 400 when every test is already in the run, 409 once the run has gone through its queue. Emits `run.tests-added`. |
| `POST /runs/:id/mark` `{ note?, pageId?, at? }` | Saves the live view's newest frame (or, with `at`, the [rewind](#rewind) frame of `pageId` at that time) to the running attempt as a `mark` artifact named by the note, and adds the note to the attempt. Returns `{ attemptId, artifact }` (201). 409 `no_frame` before the first frame arrives. |
| `POST /runs/:id/redo-broken` | Runs only the broken attempts of a finished run again, with the tests they need. |
| `GET /files/runs/…` | Artifact files (the `url` in result documents). Only files inside the data folder's `runs/`. Answers `Range` requests (206), so videos can seek. |
| `GET /trace-viewer/index.html?trace=<url>` | Playwright's trace viewer, served from the installed `playwright-core`. Pass the full URL of an attempt's `trace` artifact; the viewer opens it without uploading it anywhere. |

## Presets

Named run choices, kept per pack: tests, values and options, the same fields as `POST /runs` takes.

| Method and path | Does |
|---|---|
| `GET /presets?pack=` | Presets, by pack and name: `{ id, packId, name, choices, createdAt, updatedAt }`. |
| `POST /presets` `{ packId, name, tests?, params?, pauseOnBroken?, pauseLimitMinutes?, attempts?, trace?, video?, runVideo?, followVideo?, videoQuality?, videoFps? }` | Saves choices under a name (201). Saving a name the pack already has replaces that preset's choices. |
| `POST /presets/:id` `{ name }` | Renames a preset. 409 `conflict` when the pack has another preset with that name. |
| `DELETE /presets/:id` | Deletes a preset. |

## Reviews

A review is one reviewer's scores and note for one attempt. The reviewer is the client's name (`x-watchwright-client`, default `api`; the web page is `web`), so a person and an agent can each review the same attempt. A criterion is `{ id, title, description, kind }` with `kind` `scale` (and `scale`, the top score), `choices` (and `choices`) or `yesNo`.

| Method and path | Does |
|---|---|
| `GET /runs/:id/attempts/:attemptId/review` | `{ criteria, reviews }`: what the attempt's test is scored on, and every review of the attempt. |
| `POST /runs/:id/attempts/:attemptId/review` `{ scores?, note? }` | Saves the caller's review. `scores` maps criterion ids to a whole number on a scale, a choice's name, or `true`/`false`; `null` clears one, and criteria left out keep their score. `note` replaces the note when given. 400 `bad_score` for an unknown criterion or a score that doesn't fit it. |
| `GET /runs/:id/rubric` | The criteria for every test in the run, by test id. A run keeps the rubric its pack had when it started, so later changes to the pack don't change it. |
| `GET /reviews?run=&pack=&test=&reviewer=` | Reviews matching every filter given. |

Deleting a run deletes its reviews.

## Dashboards

A pack's [dashboard](../guide/dashboards): its tiles with each tile's numbers, worked out from the runs in range on every request.

| Method and path | Does |
|---|---|
| `GET /packs/:id/dashboards` | The pack's [dashboards](../guide/dashboards#several-dashboards) the caller may see, in order: `[{ name, audience, origin, changed, isPublic, publicTiles, updatedBy, updatedAt }]`. `origin` is `pack`, `default` (a pack without its own) or `made` (made on the page); `changed` says a pack's one was changed on the page; `isPublic` that the public sees it as a whole, `publicTiles` that the public sees its tiles marked public. |
| `GET /packs/:id/dashboard?name=&runs=&days=&filter=` | `{ name, audience, origin, changed, isPublic, publicTiles, dashboard, source, packHasOwn, updatedBy, updatedAt, range, filters, groups, boards }`, of the dashboard `name` (case doesn't count; default the first the caller may see). `boards` is the list above. 404 `not_found` for a name the pack doesn't have or the caller's role is below. `source` is `override` (changed or made on the page), `pack` (the pack's block) or `default`. `range` gives the runs read (`count`, `from`, `to`); `filters` each filter's `values` in recent runs and the `value` picked. `groups` holds each tile as `{ tile, title, data, error }`, `data` shaped by the tile's kind (`series` of `{ group, points: [{ runId, at, value }] }` for `metric`, `score` and `flags`; `rows` and `best` for `leaderboard`; `grids` for `matrix`; `items` for `failures` and `lowest`; …). `runs` or `days` read another range; `filter` picks param values, `model=q9,format=json`. |
| `GET /packs/:id/dashboard/names` | What a dashboard can name, from the pack and its latest 50 runs: `params`, `info`, `metrics` (with units), `texts`, `files`, `shots`, `flags` (with kinds), `criteria`, `sections`, `tags`, `tests`. |
| `POST /packs/:id/dashboard` `{ name?, rename?, audience?, tiles \| groups, runs?, days?, filters? }` | Saves a change to a dashboard (`name`, default the first), written as in the pack file; `audience` changes who sees it, `rename` renames one made on the page (409 `name_taken` when the pack has that name). 400 `bad_dashboard` with `detail.problems` when it isn't valid. With login on, 403 `public_tiles_admin_only` when someone below admin changes what the public sees (a public dashboard, a move to or from `public`, or the tiles marked public and the runs they read on the dashboard whose public tiles show), and 403 `audience_above_role` for an audience above the caller's own role. |
| `POST /packs/:id/dashboards` `{ name, audience?, from?, tiles? \| groups?, runs?, days?, filters? }` | Makes a dashboard on the page. `from` starts it as a copy: `default`, `empty`, or another of the pack's dashboards by name; without it, the tiles sent (or none). 409 `name_taken`, 409 `too_many_dashboards` past 10; 403 as above. |
| `DELETE /packs/:id/dashboard?name=` | A pack's dashboard: drops the change, so it is the pack's own again. One made on the page: deletes it. 403 `public_tiles_admin_only` as above, when that changes what the public sees. |

## Compare and export

| Method and path | Does |
|---|---|
| `GET /compare?runs=a,b,c` | Lines up one to six runs of the same pack: `runs` (id, params, status, counts), `criteria` by test, `rows` (one per test and attempt number, with one cell per run: status, duration, error, flags, metrics, notes, kept texts, screenshots, reviews and `score`, the mean of the scale scores on 1 to 5), and the `shotNames` and `textNames` found. Only current attempts count. 400 `mixed_packs` for runs of different packs. |
| `GET /runs/:id/changes?against=` | What changed in a run since `against`, or (without it) since the newest earlier finished, stopped or interrupted run of the same pack with the same params, preferring one with the same chosen tests. `{ previous, rows, same }`: each row is a test and attempt number with `before` and `after` (`{ runId, attemptId, status, durationMs, score, flags }`, null when that run didn't have it) and `changes` from `status`, `flags`, `score` (moved by 0.5 or more), `time` (half again as long or short, and at least 2 s apart), `new` and `gone`. `same` counts the attempts that didn't change. `previous` is null when there is no earlier run. |
| `GET /export?runs=a,b` | `{ name, markdown }`: the same runs as Markdown, one section per test, then per attempt: status, flags, metrics, the scores as a table, the reviewers' notes and links to the screenshots. |
| `GET /export.md?runs=a,b` | The Markdown as a file to download, with screenshot links to this server. |
| `GET /export.zip?runs=a,b` | A zip of the Markdown and its screenshots (`shots/<run>/<attempt>/…`), linked by relative paths, so it reads anywhere. |

Run statuses: `queued`, `running`, `pausing`, `paused`, `finished`, `stopped`, `interrupted` (the server stopped mid-run), `failed_to_start`. Attempt statuses: `passed`, `failed`, `broken`, `skipped`, `stopped`, plus `running` and `interrupted`.

## Sharing

Share links and the public status page ([Sharing](../guide/sharing)). A share link's token is 22 characters; links are looked up by the token's hash.

| Method and path | Does |
|---|---|
| `GET /shares?run=` | Share links that still work, of one run or all: `[{ id, page, runId, traces, names, createdBy, createdAt, expiresAt, views, viewedAt, run }]`, `run` being `{ packName, label, status, createdAt }`. User role. |
| `POST /shares` `{ run, days?, traces?, names? }` | Makes a link (201): the link's fields plus `token`. `page` is `#/s/<token>`, to put after the server's address. `days` from 1 to 365; without it the link works until removed. `traces` shares traces and collector files too. `names` shows reviewers by name instead of "Reviewer 1". 404 `not_found` for an unknown run. User role. |
| `DELETE /shares/:id` | Takes a link back. User role. |
| `GET /shares/dashboard` | The public status page's settings (admin): `{ on, packs, linkRuns, title, tiles, boards }`. |
| `POST /shares/dashboard` `{ on?, packs?, linkRuns?, title?, tiles?, boards? }` | Changes them (admin). `tiles` shows each pack's public dashboard (or its public tiles). `packs` is a list of pack ids, in the order shown. `boards` maps a pack id to the name of the public dashboard it shows, for a pack with more than one. |

These answer anyone, without a cookie or token, and are limited to 600 requests a minute per address (429 `too_many_requests` past that):

| Method and path | Does |
|---|---|
| `GET /shared/:token` | The shared run: `{ id, packName, label, status, startedBy, createdAt, startedAt, finishedAt, error, params, info, counts, plan, attempts, running, runVideos, traces, tiles }`. Each run video is `{ url, size }`. `tiles` is the pack's public dashboard tiles for this run, as `groups` in `GET /packs/:id/dashboard` (null without a dashboard). 404 `not_shared` when the link was taken back, expired or its run was deleted. |
| `GET /shared/:token/attempts/:attemptId` | An attempt's result document, as in `GET /runs/:id/attempts/:attemptId`, with file urls under the link, plus `reviews`: `{ criteria, list: [{ reviewer, scores, note, updatedAt }] }` (reviewers as "Reviewer 1" unless the link names them; null when the pack's `share` block keeps reviews out). Traces and collector files are left out unless the link shares them, and so is what the pack's `share` block keeps out. |
| `GET /shared/:token/files/<path>` | One file the run recorded and the link shares (ranges supported); 404 for anything else. |
| `GET /public/status` | The public status page: `{ title, linkRuns, packs: [{ packId, name, runs, tiles }] }`, each pack's last 20 runs newest first, each `{ id, label, status, counts, startedAt, finishedAt, durationMs }`; `tiles` the pack's public dashboard tiles (null when the page's `tiles` setting is off), with file urls under `/public/runs/<id>/`. 404 `dashboard_off` while it is off. |
| `GET /public/runs/:id`, `…/attempts/:attemptId`, `…/files/<path>` | A run on the status page, the same as through a share link without traces, while **Runs open read-only** is on. 404 for runs of packs not on the page. |

## Approvals

Actions marked `destructive` in `GET /actions` (deleting a run, a pack, a pack file or a preset, and `POST /stop`) run at once only when the request comes from the web page. From anything else they wait for the person to [approve them on the web page](../guide/safety#approvals). The request is held for up to 45 seconds (less than MCP clients' 60 second timeout): approved in that time, it answers as the action does; refused, it fails with 403 `refused`. Still waiting after that, it answers `202` with `{ approval, message }`; wait on the approval by its id.

An approval is `{ id, action, input, client, summary, status, answeredBy, result, error, createdAt, answeredAt, expiresAt }`. `status` is `waiting`, `approved` (it ran; `result` is the action's data), `refused`, `expired` (nobody answered in 30 minutes) or `failed` (approved, but the action failed; `error` says why).

| Method and path | Does |
|---|---|
| `GET /approvals?status=&limit=` | Approvals, newest first. |
| `GET /approvals/:id/wait?timeout=` | Waits until the approval is answered or expires, at most `timeout` seconds (default 60, up to 110), and returns it. Call again while it is `waiting`. |
| `POST /approvals/:id/answer` `{ approve }` | Approves (runs the action) or refuses. Only from the web page: 403 `not_allowed` otherwise. 409 `conflict` once it is answered. |

## Agents

| Method and path | Does |
|---|---|
| `GET /agents/seen?days=` | Agents that called the MCP server in the last `days` (default 30), most recent first: `{ name, firstAt, lastAt, lastTool, calls, started }`, where `started` counts the runs and explore sessions it started. |
| `POST /agents/install` `{ folder, agents?, mcp?, server? }` | Admins only. Does what [`watchwright init-agent`](./cli#init-agent) does, in a folder on the server's machine: `agents` is a list of `claude`, `codex`, `cursor`; `server` is the address written into the settings. Answers `{ folder, agents, wrote, commands, problems }`. 400 `install_failed` when the folder is missing. |

## Events

Everything that happens is an event with a growing sequence number: `{ seq, time, type, runId?, attemptId?, data }`.

`GET /events?after=<seq>&wait=<seconds>&runId=&types=&limit=` returns `{ events, next, head }`. With `wait` (up to 110 seconds) it holds the request until a matching event arrives, so an agent can follow a run with one request at a time: call again with `after=next`.

Event types (open set, more come with later plugins): `run.queued`, `run.started`, `run.planned`, `run.pausing`, `run.paused`, `run.resumed`, `run.decision`, `run.stopping`, `run.labeled`, `run.settings`, `run.measured` (`sizeBytes`: when a run ends, and about once a minute while it goes), `storage.low` (`freeBytes`, `warnBelowGB`, `stopBelowGB`, `videosOff`), `runs.cleaned` (`by`, `count`, `bytes`, `rules`), `videos.compress.started` (`by`, `quality`, `videos`, `bytes`), `videos.compressed` (`by`, `state`, `quality`, `videos`, `savedBytes`), `runs.restarted` (`interrupted`, `resumed`: the runs the last stop interrupted, once the server is up again), `run.finished`, `run.interrupted`, `run.failed_to_start`, `run.log`, `run.info`, `run.tests-added`, `run.items-added` (items a job kind added to its running run, in batches, with `total` so far; a run's `options.added` lists them, and a resumed run keeps them), `attempt.started`, `attempt.step`, `attempt.log`, `attempt.flag`, `attempt.artifact` (a video's row comes with `size` 0 while it's encoded after the attempt), `attempt.video` (`path`, `size`, `error`: an attempt video is encoded, or couldn't be and its row is gone), `attempt.finished` (both carry `attempt`, the attempt's row as `GET /runs/:id` lists it, so a page can patch it in instead of fetching the run), `page.opened`, `page.navigated`, `page.active`, `page.closed`, `video.unavailable`, `pack.added`, `pack.loaded`, `pack.reload_failed`, `pack.reloaded`, `pack.removed`, `editor.file_changed`, `review.saved`, `record.started`, `record.status`, `record.replay-step`, `record.agent-step`, `record.step`, `record.step-updated`, `record.step-removed`, `record.ended`, `signin.saved`, `schedule.created`, `schedule.updated`, `schedule.deleted`, `schedule.fired`, `schedule.skipped`, `schedule.missed`, `schedule.failed`, `alert.sent`, `alert.failed`, `alert.channel_changed`, `alert.rule_changed`, `approval.requested`, `approval.answered`.

## Live WebSocket

`ws://127.0.0.1:7420/api/v1/live`. The server greets with `{ "type": "hello", "data": { version, head } }`. Send

```json
{ "type": "subscribe", "runId": "1a2b3c4d", "after": 0, "frames": true }
```

to get the run's events after `after` (then new ones) as `{ "type": "event", "data": <event> }` text messages, and, with `frames`, binary messages with the screencast: a 4-byte big-endian header length, a JSON header `{ runId, pageId, timestamp, width, height }`, then a JPEG. Leave out `runId` for every event and no frames. With `runId`, `"logTail": 5000` replays only the run's newest 5,000 log lines (`attempt.log`, `run.log`) and every other event; a `{ "type": "backlog", "data": { "skippedLogs": n } }` message first says how many older lines it left out. The run page does this, so a run with a long log opens at its tail. With `"batch": true` the backlog comes as `{ "type": "events", "data": [<event>, …] }` messages of up to 1,000 events each (new events still come one by one), so a viewer can take a long log in one go. With `frames`, the newest frame of each page comes before the backlog. Send `subscribe` again to change it. A viewer that falls behind skips frames and only ever gets the newest one per page.

With `frames`, `"video": ["vp9", "vp8"]` (the codecs the viewer can decode) asks for the run's pages as a video stream instead of JPEG frames: about a tenth of the data or less, for viewers on a slow network. The server encodes VP9 when its ffmpeg has it (Playwright's current one does), else VP8. A `{ "type": "stream", "data": { "video": "vp9" } }` message says the viewer gets it, or `{ "video": null, "reason": "no_encoder" }` (the server can't encode any of them) or `"reason": "codec"` (no codec the server knows was asked for) that frames come as before. Each stream message has the same layout, its header with `video` (the codec) and `key` (a key frame, where decoding can start), then one frame for a WebCodecs `VideoDecoder`. A new viewer gets each page's frames since its newest key frame first; there is a key frame at least every 60 frames, and a viewer that falls behind skips a page's frames until the next one. The server encodes a run's pages only while someone watches them this way.

### Rewind

While a run is going, the server keeps the last 30 seconds of its screencast in memory, at most five frames a second per page. A listed frame stays fetchable for 30 seconds after it leaves the list, so a viewer can still load the oldest frames of the list it fetched. Nothing is written to disk, and the frames are dropped when the run ends.

| Route | What it does |
|---|---|
| `GET /live/:runId/rewind` | `{ windowMs, frames }`, oldest first. Each frame is `{ pageId, timestamp, width, height, url }`. |
| `GET /live/:runId/rewind/:pageId/:timestamp.jpg` | The kept frame of that page at `timestamp`, or the last one before it, as a JPEG. 404 once it has left the buffer. |

`POST /runs/:id/mark` with `{ pageId, at }` saves a rewind frame instead of the newest one.
