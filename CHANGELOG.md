# Changelog

## Unreleased

### Added
- String variables and collection modes support localized text. Bind strings to text layers,
  inspect their resolved values, and set or clear a node's explicit mode. A prototype reaction
  can run ordered actions to set a string, change a mode and close an overlay.
- `variables.list` lists local collections, modes and values. `variables.upsertColor` creates or
  updates a color in a specific mode. `variables.bindPaint` binds it to a solid fill or stroke,
  and `variables.inspectPaint` reports the effective mode and resolved color on a node or instance.
- `prototype.inspect` reads saved reactions, actions and transitions on a page or frame and can
  include the page's flow starting points. Both prototype and variable listings support pagination.
- Pages can be deleted: `{"op":"page","action":"delete","id":"…"}`, or
  `figma-ultimate page delete <pageId>`. It is refused, `not-started`, for the file's only page
  (`last-page`) and for a page that other work is using (`page-busy`): a zone on it in flight or
  held, a task lane bound to it, held work in the file, or another queued or running job aimed at
  it. The daemon checks at admission and again at the job's turn; the plugin checks its own running
  and queued jobs again after the last await. The open page is left for its neighbour first. The
  result names the deleted page and counts its top-level nodes, and the page leaves the console map.
- `figma-ultimate remove <nodeId…>` deletes frames, sections, groups or other nodes by id.
- Instances can be changed after they are created. `update` takes `swap` (a component id) on an
  instance or a nested instance, and `props` sets component properties by the name Figma shows,
  on an `INSTANCE` spec or in an `update`. `component.inspect` lists a node's properties with their
  types, values and variant options. `tree` with `"hidden": true` lists layers hidden inside
  instances.

- A paint can follow a color variable from the moment a layer is made:
  `{ "variable": "<variable id>", "color": "#fallback" }` in `fill`, `stroke` or text `color`, in
  `create` and `update`. The variables a request names are looked up before anything changes, so
  an unknown id is refused and nothing is created or changed. A themed screen no longer needs one
  `variables.bindPaint` per paint.

- On Windows, `doctor` reports an installation that only one packaged app can see
  (**Installation: only the app … can see it**), and `setup`, `start`, `restart`, `register` and
  `autostart on` refuse to use it. Windows gives an app installed as a package, such as the Claude
  desktop app, a private `%APPDATA%`: an agent inside it that ran `npm install -g` produced a copy
  that Figma could not open and sign-in could not start, while every check run inside the app
  passed. Remove such a copy where it was made (`npm uninstall -g figma-cli-ultimate`) and install
  from a terminal outside the app.

### Fixed
- `update` with `"visible": false` on a layer inside an instance hid the layer and then failed,
  which left a batch `partial` and its channel held. The plugin skips invisible instance layers,
  so the layer could no longer be read once hidden. `update` now summarizes the layer before it
  hides it, and looks a hidden layer up with the skip off only when the usual lookup finds
  nothing: a layer inside an instance can be hidden, shown again and changed while hidden.

### Changed
- The README walks through pairing, creating a frame and exporting it. The [reference guide](docs/guide.md)
  includes screenshots of pairing, all eight console sections and all three themes.
- `stop`, `restart` and a `setup` that needs a restart refuse when the running bridge was started
  from another installation folder, and `doctor` names that folder. A clone installed as a copy
  (`npm install -g --install-links .`) can now be edited and tested while agents use the bridge:
  nothing run from the clone replaces the installed daemon. Before, a restart from the clone moved
  the bridge to the clone's build, and every open plugin window was refused (build mismatch) until
  it was closed and run again.
- `doctor` run from such a clone reports automatic start and the plugin's registration as the
  installation's (**on for the installation in …**, **registered from the installation in …**) and
  exits 0 while the builds match. It used to mark both as problems and say to run `autostart on`,
  which is refused there, and to import the clone's manifest, which adds a second copy of the
  plugin in Figma. When the bridge is down or runs another build, the arrow gives the
  installation's own command. An automatic start left behind by a folder that no longer exists is
  named as such, with the two files to delete.
- `remove` looks up every id before deleting anything. A page or the document among them refuses the
  whole request, `not-started`; it used to pass a page straight to Figma.
- In Figma's dark appearance the default IOS theme is graphite: near-black neutral surfaces, gray
  type and hairlines, a darker sidebar and a gray selection pill. Color stays only where it carries
  meaning: status pills, data and charts, progress, focus, and an amber attention panel. Figma's
  light appearance is unchanged. The previous blue-gray dark is the new **IOS Blue** theme, which
  matches IOS in light; a saved IOS choice opens in graphite.

## 3.1.0 — 2026-11-17

### Changed
- Page select attempts a native `loadAsync()` rejection again, up to 3 attempts. No attempt starts
  45 s or more after the request began. A cold heavy page can outlast one native load (the
  2026-10-20 failures took about ten seconds). Cancellations, bridge failures and the switch itself
  are never retried. A retried load's receipt carries `loadAttempts` and `loadErrors`.
- The daemon connects one file per CPU core, minus one (31 on a 32-core machine). It used to stop at
  4 files on every machine. `FIGMA_ULTIMATE_MAX_FILES` sets the number by hand; a machine with four
  cores or fewer connects fewer files than before unless it is set. The limits on simultaneous
  handshakes and saved reconnect credentials grow with the file limit. A refused window reads
  "File limit reached: N files at once on this computer. Close the plugin in another file, then
  retry." in place of "Worker capacity exceeded".

### Fixed
- The plugin window's attention panel lists only its own file's held items, under the file's name,
  and names the other files that hold the rest. It used to offer **Release after review** for every
  file's items, and the daemon refused each one that belonged to another file.
- Plugin windows reconnect by themselves after `figma-ultimate restart` or any other clean daemon
  shutdown. The daemon closed them with the code it uses for refusals, so every window stopped at
  "Daemon shutting down" until someone clicked **Retry connection**. A new plugin build still needs
  the plugin reopened in each file.

## 3.0.0 — 2026-10-20

First release packaged on its own as **figma-cli-ultimate**.

### Added
- `figma-ultimate` CLI: `setup` (build, start, automatic start, plugin registration, pairing),
  `doctor`, `status`, `start`/`stop`/`restart`, `autostart`, `register`, `approve`, `pair`,
  `uninstall`, and file commands (`files`, `info`, `pages`, `find`, `children`, `tree`, `export`,
  `send`, `layout`, `cancel`) with `--file NAME|KEY`.
- Agent skills for Claude Code and Codex in `skills/`: **figma-ultimate** (files, reading, building
  with `layout` and `send`, verifying, the failure contract, highways) and **figma-ultimate-setup**
  (`doctor`, first-time setup, pairing, what needs the user's OK).
- `figma-ultimate skills install [--claude] [--codex] [--user|--project] [--force]` copies them into
  `~/.claude/skills` and `~/.agents/skills` (default) or the current folder's `.claude/skills` and
  `.agents/skills`. Running it again updates untouched copies and leaves edited ones alone unless
  `--force`.
- CLI errors end with the outcome and request id (`[kind] · outcome: … · request: …`), so a caller
  knows whether it may retry.
- Pairing approval in the terminal (the Windows dialog remains when no terminal is waiting).
- Optional automatic plugin registration in Figma Desktop's settings (`--register-figma`).
- Package exports: `figma-cli-ultimate` (file-bound client) and `figma-cli-ultimate/client`.
- Install from GitHub: `npm install -g github:camilogo1200/figma-cli-improvement`.
- Highways: one private loopback port per agent and file, turn-taking inside the plugin, holds
  scoped per channel, resume on either end, release after review.
- Worker console: banner start mode, resizable window, close confirmation, Highways tab, canvas map
  with live zones and page sketches, per-highway timeline, reads and snapshots in Activity.

### Changed
- The lobby moved from port 3456 to **3049**, so it no longer clashes with the original figma-cli.
- Settings moved to `~/.figma-cli-ultimate`; environment variables are `FIGMA_ULTIMATE_*`.
- The plugin id is now `figma-cli-ultimate` (register it again and pair once).
- Clients accept a daemon of the same build from any install folder.
- Requires Node.js 20 or newer.
- `update` changes only the fields its spec names. It no longer turns fixed auto-layout axes into hug
  when `w`/`h` are left out, and a text update keeps the node's font, colour and wrapping unless they
  are sent; text fields such as `color` or `size` also apply without `text`.
- `setup` and `doctor` name the folder an earlier version still runs from and say how to upgrade it
  there. `setup` from a clone without the `figma-ultimate` command says how to add it
  (`npm install -g .`), and `bin/` is checked out with LF so that command leaves the clone unmodified.
- The README explains why pairing exists, the first-time **Show details → Connect this computer**
  click, and what happens on later days (automatic start, reopening the plugin per file).

### Removed
- The original figma-cli commands and modes (`render`, `eval`, tokens, blocks, shadcn, extract,
  motion, Yolo and Browser modes, voice plugin) with their docs and tests.

### Upgrading from an earlier version of this bridge
Install, then run `figma-ultimate setup`. It turns off the earlier automatic start, stops the earlier
daemon when idle, and moves pairings and reservations. Reopen the plugin in each file and pair once.
