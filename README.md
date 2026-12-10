# Figma CLI Ultimate

![Three agent connections feeding a shared design canvas](docs/images/hero.png)

Build a frame, change a component instance, wire a prototype, or export a PNG in an open **Figma Desktop** file. You can work from a terminal, a Node.js script, Claude Code, or Codex. When several agents share a file, the plugin gives each its own connection and shows their work in a console inside Figma.

[Quickstart](#quickstart) · [Create your first frame](#create-your-first-frame) · [Feature list](#what-you-can-do) · [Worker console](#see-what-is-running) · [Full reference](docs/guide.md)

## Quickstart

You need **Figma Desktop**, **Node.js 20 or newer** with npm, and **Git**. The bridge pairs locally with the desktop plugin, so setup requires no Figma API key. If you already use an earlier version from a clone, follow the [upgrade instructions](docs/guide.md#47-update-restart-uninstall) in that clone.

1. **Install and start the bridge.** Run these commands in your own terminal. On Windows, use PowerShell or Windows Terminal so Figma and the sign-in companion can both find the installation.

   ```sh
   npm install -g github:camilogo1200/figma-cli-improvement
   figma-ultimate setup
   ```

2. **Import the plugin.** Setup prints the path to `manifest.json` and tries to copy it to your clipboard. In a Figma Desktop design file, choose **Plugins → Development → Import plugin from manifest…** and select that file. You only need to import it once.

3. **Connect this computer.** Run **Plugins → Development → figma-cli-ultimate** in the design file. In its banner, click **Show details → Connect this computer**. Compare the six-digit number with the one in your setup terminal. When they match, press **Y** in the terminal.

   <details>
   <summary>See the pairing screen</summary>

   <img src="docs/images/console-pairing.png" width="470" alt="Plugin asking you to match its example six-digit confirmation number with the terminal">

   The number in this screenshot is an example. Use the one in your own plugin window.
   </details>

4. **Check your connection.** Run the following and look for your design file's name and current page in the output.

   ```sh
   figma-ultimate files
   figma-ultimate pages
   ```

**Next time**, open the plugin in each design file you want to work on and leave its banner open. It remembers the pairing. Windows setup enables automatic start at sign-in by default. On macOS, run `figma-ultimate start` after signing in. The documented desktop test environment is Windows 11.

If your file is missing, `figma-ultimate doctor` prints the next command or click. With several files connected, add `--file "Checkout"` to file commands, replacing `Checkout` with a unique name or the file key from `files`.

## Create your first frame

Open the plugin in a scratch design file. Save this as **welcome.json** in your terminal's working directory.

```json
{
  "label": "First frame",
  "specs": [{
    "name": "Welcome card", "w": 320, "h": 160,
    "layout": "COL", "p": 24, "gap": 8, "radius": 16, "fill": "#18232A",
    "children": [
      { "type": "TEXT", "text": "Hello, Figma", "size": 28, "color": "#FFFFFF" },
      { "type": "TEXT", "text": "Created from the terminal.", "size": 16, "color": "#D1DEDF" }
    ]
  }]
}
```

```sh
figma-ultimate layout welcome.json
```

The bridge finds free space on the current page and returns the new frame in `created`. Copy its `id` into the next two commands in place of the example `12:34`. The first shows the frame and its two text layers. The second saves a PNG in your working directory.

```sh
figma-ultimate tree 12:34
figma-ultimate export 12:34 welcome.png
```

### Use Claude Code or Codex

Run `figma-ultimate skills install` and start a new agent session. To install the skills only in the current project, add `--project`. Try asking **“Find the Welcome card in my open Figma file and export it as a PNG.”** The bundled skills cover file selection, design operations, verification, and setup. [Agent workflow](skills/figma-ultimate/SKILL.md) · [Setup and troubleshooting](skills/figma-ultimate-setup/SKILL.md)

## What you can do

| Task | Features available from the plugin and CLI |
| --- | --- |
| Inspect a design | List files and pages, find layers by name, identify duplicate root names, read a layer tree, inspect hidden instance children, and list installed fonts. |
| Build screens | Create frames, auto layouts, text, shapes, SVGs, sections, and components. Use image fills, gradients, effects, and local color variables. Place groups of screens in available space with `layout`. |
| Edit components and instances | Create instances, inspect component properties and variant options, set text and boolean properties, swap nested icons, override paints, and hide or reveal layers. |
| Work with variables | List local collections and modes, create or update color and string variables, bind fills, strokes, or text, inspect resolved values, and set or clear a node's explicit mode. |
| Wire prototypes | Add click or key triggers, navigation, back actions, transitions, and flow starting points. Order actions to change a string value or mode and close an overlay. Inspect saved reactions and destinations. |
| Manage and check files | Create, rename, reorder, recolor, select, or delete pages. Update or remove nodes by ID. Audit text contrast, small tap targets, and overflow. Export a node as a PNG. |
| Automate a workflow | Pass a JSON command or an ordered batch to `send`. In Node.js, use `forFile()` for a file-bound client with progress, cancellation, and its own queue. |
| Coordinate agents | Each agent can open a private connection called a **highway**. Agents take turns inside a file and can run in parallel across files. Reserved areas protect layout jobs. Interrupted writes carry an outcome for review before retrying. |

For copyable requests and exact fields, use the [operation and node spec](skills/figma-ultimate/references/spec.md). For terminal commands, scripting, and handling failures, see the [command reference](skills/figma-ultimate/references/commands.md) and [recovery guide](skills/figma-ultimate/references/recovery.md).

## See what is running

In the banner, choose **Show details → Open console ↗**. **Overview** summarizes the work, **Workers** shows the job in each file, and **Highways** shows each agent's connection. Use **Canvas map** to find the area being edited, **Timeline** and **Dispatch** to see when a job ran or waited, **Resources** to check daemon memory, and **Activity** to inspect its outcome.

![Current worker console in the graphite dark appearance, showing connected files and work awaiting review](docs/images/console-dark.png)

The screenshots use the shipping plugin UI with sample jobs. Minimize to the banner to keep working on the canvas. Closing the plugin disconnects its file. [Screenshots of every console section and all three themes](docs/guide.md#6-the-plugin-ui-banner-and-worker-console)

## Reference

- [Installation, pairing, upgrades and uninstall](docs/guide.md#4-install-and-run)
- [Multi-agent scripting and batches](docs/guide.md#5-using-the-bridge)
- [Architecture and canvas reservations](docs/guide.md#3-how-it-works)
- [Diagnostics](docs/guide.md#12-diagnostics) · [Test evidence](docs/guide.md#13-testing-and-measured-evidence) · [Known limits](docs/guide.md#15-known-limits)
- [Security and local data](SECURITY.md) · [Changelog](CHANGELOG.md) · [Contributing](docs/guide.md#18-contributing)

Figma CLI Ultimate is a fork of Sil Bormüller's figma-cli, maintained by Cristhian Camilo Gómez Narváez. This fork uses the `figma-ultimate` command and structured JSON operations. [Project history](docs/guide.md#16-relationship-to-figma-cli) · [MIT license](LICENSE)
