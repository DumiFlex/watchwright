<!-- Made from https://dumiflex.github.io/watchwright/reference/mcp by `pnpm --filter watchwright skill-references`; edit the site page, not this file. -->

# MCP tools

Watchwright is an [MCP](https://modelcontextprotocol.io) server, so AI agents such as Claude Code, Codex, Cursor or Claude Desktop can run your packs, follow runs, read results and look at screenshots. Every run an agent starts shows live on the web page, under the agent's name, like any other run.

## Connect

The server answers MCP at `http://127.0.0.1:7420/api/v1/mcp` while it runs (`watchwright serve`). Agents that take an address connect there:

```bash
# Claude Code
claude mcp add --transport http watchwright http://127.0.0.1:7420/api/v1/mcp
# Codex
codex mcp add watchwright --url http://127.0.0.1:7420/api/v1/mcp
```

For Cursor, add it to `.cursor/mcp.json`:

```json
{ "mcpServers": { "watchwright": { "url": "http://127.0.0.1:7420/api/v1/mcp" } } }
```

Clients that start a process instead (Claude Desktop's local servers) run `watchwright mcp`, which speaks MCP on stdio and passes every call to the server. When no server answers, it starts one in the background, which keeps running after the agent is gone, so its runs go on. `--server <address>` picks another server, and `--no-start` turns starting one off.

```json
{ "mcpServers": { "watchwright": { "command": "watchwright", "args": ["mcp"] } } }
```

Both doors offer the same tools and behave the same.

### With login on

On a server with [login](https://dumiflex.github.io/watchwright/guide/safety#login) on, there is still one MCP address, and each person's agent connects with that person's own API token, sent as `Authorization: Bearer <token>`. Tool calls then run as that person: their role decides which tools work, runs show who started them ("Sam via Claude Code"), and deletions wait for that person's approval. **Settings › Agents** makes a token for the agent and shows the settings with it filled in, once:

```bash
# Claude Code
claude mcp add --transport http watchwright https://ww.example.com/api/v1/mcp --header "Authorization: Bearer $WATCHWRIGHT_TOKEN"
# Codex reads the token from the environment
codex mcp add watchwright --url https://ww.example.com/api/v1/mcp --bearer-token-env-var WATCHWRIGHT_TOKEN
```

```json
{ "mcpServers": { "watchwright": { "url": "https://ww.example.com/api/v1/mcp", "headers": { "Authorization": "Bearer ${env:WATCHWRIGHT_TOKEN}" } } } }
```

`watchwright mcp --server <address>` sends `WATCHWRIGHT_TOKEN`, or the token [`watchwright login`](cli.md#login) saved for that server. The token goes in a header, never in the address, because addresses end up in logs and history. Removing the token in **Settings › Your account** cuts that agent off.

## Who is calling

Runs, pauses, reviews and approvals carry the agent's name. It is the name the MCP client gives (`claude-code` shows as **Claude Code**), unless the request sets the `x-watchwright-client` header (over HTTP) or `watchwright mcp` gets `--as <name>`.

## Tools

The tools are the [actions](https://dumiflex.github.io/watchwright/reference/http-api) marked for agents; a tool's description is the action's title and a hint for agents. `call_action` reaches every other action, including those of plugins added later.

| Tool | Action | Does |
|---|---|---|
| `list_packs` | `packs.list` | The packs added to the server. |
| `get_pack` | `packs.get` | One pack: its tests, parameters, flag kinds and load errors. |
| `add_pack` | `packs.add` | Adds a pack by its folder. |
| `create_pack` | `packs.create` | Writes a starter pack into a folder and adds it. |
| `list_pack_files` | `packs.files` | A pack's text files. |
| `read_pack_file` | `packs.file` | Reads one, with the stamp to save it back. |
| `write_pack_file` | `packs.file-save` | Saves or creates one and reloads the pack; the answer lists load problems. |
| `delete_pack_file` | `packs.file-delete` | Deletes one, after the person approves. |
| `propose_change` | `proposals.create` | With login on, only admins change code files; anyone else proposes the change, with a note, for an admin to review and apply. |
| `get_proposal` | `proposals.get` | What became of a proposed change: waiting, applied or declined, with the admin's reply. |
| `check_test` | `packs.check-yaml` | Checks a YAML test without saving it. |
| `test_format` | `packs.yaml-schema` | The JSON Schema of YAML tests. |
| `start_run` | `runs.start` | Starts a run. The pack can be named by its id, its name or its folder. The answer ends with the run's page on this server ("Watch it live: …"), and the server's instructions give its web page address, so agents point people to the right port. |
| `list_runs` | `runs.list` | Runs, newest first. |
| `pack_dashboard` | `dashboards.get` | A pack's dashboard tiles with their numbers over the latest runs, to answer questions across runs (which setup scores best, what got slower, which tests flip). `name` picks one of a pack's dashboards; the answer's `boards` lists them. |
| `get_run` | `runs.summary` | A run in brief: status, counts and one line per attempt. |
| `wait_for_run` | `runs.wait` | Waits up to 110 seconds for the run to end or pause; call again with the cursor. |
| `control_run` | `runs.control` | Pause, resume, retry, skip, stop or stop now. |
| `get_attempt` | `runs.attempt` | One attempt's full result. |
| `get_file` | `runs.file` | A run's file: a screenshot comes back as an image the model can see, a text as text. |
| `delete_run` | `runs.delete` | Deletes a run, after the person approves. |
| `get_rubric` | `reviews.rubric` | What each test of a run is scored on. |
| `save_review` | `reviews.save` | Scores an attempt, filed under the agent's name. |
| `explore_start` | `record.start` | Opens the site in a browser the person can watch, for exploring before writing a test. |
| `explore_look` | `record.look` | The page: address, title, aria snapshot with refs (`e4`), and a screenshot as an image when asked. |
| `explore_do` | `record.do` | Runs test steps on the page until one fails; a target can be a ref from the snapshot. Answers each step's outcome and a fresh look. |
| `explore_stop` | `record.stop` | Ends the session and answers its steps as YAML for a test. |
| `wait_for_approval` | `approvals.wait` | Waits for the person to answer an approval. |
| `list_actions` | `core.actions` | Every action, for `call_action`. |
| `call_action` | any | Calls an action by name with its input. |

Answers are the action's data as JSON text. An error comes back as a tool error with its code and message (`not_found: No run with id …`), so the agent can read and fix it. Input is checked against the action's schema, through `call_action` too, and a field the action doesn't take is refused (`invalid_input: runs.list doesn't take the field "packId". It takes: …`) rather than ignored.

## Exploring

Before writing a test, an agent can try the site in an explore session. It is a [recording](https://dumiflex.github.io/watchwright/guide/recording) the agent drives: the person sees it on the web page (the Runs page shows it with **Watch**) and can click and type in it too.

1. `explore_start` opens the site (`{ "packId": "Shop" }`; with `testId` and `replay`, a test's first steps run first).
2. `explore_look` reads the page as an aria snapshot. Each element there carries a ref:

   ```yaml
   - heading "Fixture home" [level=1] [ref=e2]
   - button "Add one" [ref=e3]
   ```

3. `explore_do` runs steps, written as in [YAML tests](yaml-steps.md) but as JSON. A target can be a ref: `{ "click": { "ref": "e3" } }`. The ref is swapped for the element's own target (`{ role: button, name: Add one }`), checked to pick out that element alone, before the step runs, so the steps it keeps are ones a test can use. It stops at the first step that fails and answers with each step's outcome and a fresh look.
4. `explore_stop` ends the session and answers its steps as `yaml`, ready to go under a test's `steps:` with `write_pack_file`.

Refs last until the page changes; a ref that is gone answers with an error asking for a fresh look. A session closes after 15 minutes without a call.

## Asking the person

Tools that delete something (`delete_run`, `delete_pack_file`, and any destructive action through `call_action`) don't run until the person approves them on the web page; see [Approvals](https://dumiflex.github.io/watchwright/guide/safety#approvals). The call waits up to 45 seconds; after that it answers with the approval's id, and the agent waits on with `wait_for_approval`. A refused approval comes back as a `refused` error.
