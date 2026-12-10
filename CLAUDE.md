# figma-cli-ultimate

Multi-agent bridge for Figma Desktop: a daemon (lobby on `127.0.0.1:3049`), one private highway port
per agent and file, a Figma plugin that executes structured JSON commands, and the `figma-ultimate`
CLI. The [README](README.md) walks through setup and a first frame. The [reference guide](docs/guide.md)
covers scripting, console views, recovery and development.

## Using the bridge (when the user asks for Figma work)

| User says | Do |
|---|---|
| "set it up" / "connect to Figma" | `figma-ultimate setup` (or `node bin/figma-ultimate.mjs setup` from this repo) |
| "is it working?" / something fails | `figma-ultimate doctor`, then follow its arrows |
| "which files are open?" | `figma-ultimate files` |
| "what's on the page" | `figma-ultimate info`, `pages`, `children`, `find <name>`, `tree <id>` |
| "build these screens" | `figma-ultimate layout layout.json` (auto-placed, reserved zone) |
| "run these commands" | `figma-ultimate send commands.json` (array = one batch, ≤128) |
| "screenshot this" | `figma-ultimate export <nodeId> out.png` |
| "change this component" | Inspect the instance with `component.inspect`, then use `update` with `props` or `swap` |
| "theme or localize this screen" | Use the color, string, mode and binding operations in the [spec](skills/figma-ultimate/references/spec.md) |
| "show me the prototype links" | Send `prototype.inspect` for the page or frame, then follow `nextCursor` |
| "delete these frames / this page" | `figma-ultimate remove <nodeId…>` / `figma-ultimate page delete <pageId>`, only what the user named |
| several files open | add `--file "<name part>"` or `--file <fileKey>` |
| "use it from Claude Code / Codex" | `figma-ultimate skills install` (`--project` for this folder) |

Rules:

1. **There is no `eval` and no `render`.** The original figma-cli's commands are not part of this
   project. Use structured ops: `create`, `update`, `find`, `children`, `tree`, `remove`, `select`,
   `page`, `audit`, `fonts`, `reactions`, `flowStart`, `image`, `exportImage`, `component.inspect`.
2. Scripts that run long or alongside other agents use a highway: `forFile(fileKey)` from
   `file-client.mjs` (the package's main export) or `openHighway()` from `bridge/fig.mjs`.
3. Create with an explicit `parent` page id, `select: false`, `zoom: false`. Await parents before
   children and created ids before wiring reactions.
4. **Retry only what was reported `not-started`.** Never clean up by name and never replay a section
   after a failure. `uncertain` / held work is for the human: point them at the console's attention
   panel (reconcile or release after review).
5. Never delete existing nodes the user did not ask you to delete.
6. Never restart the daemon, reload the plugin, or edit `~/.figma-cli-ultimate` without the user's
   approval. A restart refuses while work is active; do not force around it.

## Working on this repository

- `npm test` stamps the build and runs every suite (real plugin/UI/daemon sources against mocks; it
  never touches a working daemon, Figma's settings or a document). Keep it green.
- After changing `plugin/ui.html` or a diagram: `npm run docs`, commit PNGs with their sources.
- **This checkout is for development; the bridge in use runs from an installed copy** (under
  `npm root -g`, the `figma-ultimate` on PATH). Editing here and `npm test` never reach it. Use
  `figma-ultimate …` for real Figma work, not `node bin/figma-ultimate.mjs …`: once these sources
  differ from the installed build, this folder's CLI and `file-client.mjs` are refused
  (`build-mismatch`). That is expected. Never answer it with `start`, `stop`, `restart` or `setup`
  from this folder (`stop`, `restart` and a `setup` that needs a restart refuse: "The bridge runs
  from another installation"). `doctor` from this folder is safe: it reports the bridge, automatic
  start and the plugin's registration as the installed copy's ("on for the installation in …"),
  and those lines need no fix. Never run `autostart on` or import this folder's manifest in Figma.
- Putting finished changes into use is the user's decision, because every open plugin window must
  then be closed and run again. Once per release, with workers idle, in this order:
  `figma-ultimate autostart off`, `figma-ultimate stop`, `npm test`,
  `npm install -g --install-links .` (a real copy; plain `npm install -g .` links this folder and
  every edit becomes live again), `figma-ultimate setup`. The bridge and its companion work from the
  installed folder, and Windows cannot replace a folder in use: without the first two commands the
  install fails with `EBUSY` and changes nothing. See the [source checkout workflow](docs/guide.md#48-after-editing-the-source).
- **On Windows the user runs those commands in their own terminal; do not run them from an agent
  session inside the Claude desktop app** (or another app installed as a Windows package). There,
  npm writes under a private `%APPDATA%` that only that app sees: Figma cannot open the manifest and
  the start at sign-in finds nothing. `doctor` names such a copy ("Installation: only the app … can
  see it") and `setup`, `start`, `restart`, `register` and `autostart on` refuse to use it.
  Processes an agent starts there (daemon, companion) are also closed when the app updates, even
  from a real installation. If the bridge is down, `figma-ultimate start` is fine as a stopgap; the
  companion started at sign-in takes over when that daemon is closed.
- **Never write the token `import (` anywhere in `plugin/code.js`, comments included.** Figma rejects
  the whole plugin source and the window closes.
- Wire limits live in `src/lib/bridge-protocol.js` and are mirrored in `plugin/code.js`; the port is
  `DEFAULT_PORT` there and `DAEMON_PORT` in `plugin/ui.html`. Change both sides together.
- Layout: `bin/` + `cli/` (the CLI), `bridge/` (client, launcher, companion), `src/` (daemon and
  coordinator), `plugin/` (Figma plugin), `docs/` (diagram sources, images, renderer), `tests/`.
- `skills/` holds the agent skills that `figma-ultimate skills install` copies (one folder per skill,
  short SKILL.md, detail in `references/`). When an op, spec field, CLI command or outcome changes,
  update them too; `tests/bridge-setup.test.js` checks their frontmatter and links.
- `cli/previous-version.mjs` and `PREVIOUS_STATE_DIR` in `src/lib/bridge-state.js` are the only places
  that name the pre-3.0 installation; they exist to upgrade it.
