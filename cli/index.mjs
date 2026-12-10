// figma-ultimate: install, connect and drive the figma-cli-ultimate bridge.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fig from '../bridge/fig.mjs';
import { stampBuild, start, stop, restart, existing, otherInstallation } from '../bridge/launcher.mjs';
import { buildIdentity, PROJECT_ROOT } from '../src/lib/bridge-build.js';
import { STATE_DIR, previousStatePending } from '../src/lib/bridge-state.js';
import { retirePrevious, previousDaemon, previousFolder, PREVIOUS_PORT, UPGRADE_IN_PLACE } from './previous-version.mjs';
import { MANIFEST_PATH, figmaSettingsPath, readFigmaSettings, registration, registerInFigma, copyToClipboard } from './figma-plugins.mjs';
import { installSkills, bundledSkills } from './skills.mjs';

const VERSION = JSON.parse(readFileSync(join(PROJECT_ROOT, 'package.json'), 'utf8')).version;
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, text) => color ? `\x1b[${code}m${text}\x1b[0m` : text;
const ok = text => console.log('  ' + paint(32, '✓') + ' ' + text);
const bad = text => console.log('  ' + paint(31, '✗') + ' ' + text);
const note = text => console.log('  ' + paint(36, '•') + ' ' + text);
const hint = text => console.log('    ' + paint(90, text));
const heading = text => console.log('\n' + paint(1, text) + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => process.platform === 'win32' ? String(a).toLowerCase() === String(b).toLowerCase() : a === b;
const quoted = files => files.map(f => `“${f.file || f.fileKey}”`).join(', ');
const OPEN_PLUGIN = 'open a design file and run Plugins → Development → figma-cli-ultimate';

const HELP = `figma-cli-ultimate ${VERSION}

Setup and lifecycle
  figma-ultimate setup        Everything, once: build, start, automatic start, register, connect
      --register-figma          also register the plugin in Figma's settings (quit Figma first)
      --no-autostart            skip automatic start at sign-in
      --no-wait                 do not wait for the plugin to connect
  figma-ultimate doctor       Check every piece and print the next step
  figma-ultimate status       One-line summary (--json for details)
  figma-ultimate start | stop | restart
  figma-ultimate autostart on|off
  figma-ultimate register [--figma-settings]
  figma-ultimate approve      Approve a waiting plugin connection in this terminal
  figma-ultimate pair         Print a two-minute manual pairing code
  figma-ultimate uninstall    Turn off automatic start and stop the bridge

Agent skills (Claude Code and Codex)
  figma-ultimate skills install   For this user: ~/.claude/skills and ~/.agents/skills (--user)
      --project                   into this folder's .claude/skills and .agents/skills instead
      --claude | --codex          only one of the two agents (default: both)
      --force                     also replace copies that were edited by hand

Working with files (JSON output; --file NAME|KEY when several files are connected)
  figma-ultimate files                 Connected files
  figma-ultimate info | pages | ping
  figma-ultimate find <name>           Nodes whose name contains <name>
  figma-ultimate children [prefix]     Page children, with duplicate names
  figma-ultimate tree <nodeId>
  figma-ultimate export <nodeId> [out.png]
  figma-ultimate send <commands.json>  One command or an array (a batch)
  figma-ultimate layout <layout.json>  {"specs":[…], "label":"…"}: placed in free space
  figma-ultimate remove <nodeId…>      Delete frames, sections, groups or any other node by id
  figma-ultimate page delete <pageId>  Delete a page (refused for the only page or a page in use)
  figma-ultimate cancel [requestId]
  figma-ultimate highways | lanes | workers | diagnostics
`;

function parse(args) {
  const flags = {}, rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--file' || a === '-f') flags.file = args[++i];
    else if (a.startsWith('--file=')) flags.file = a.slice(7);
    else if (a === '-h') flags.help = true;
    else if (a.startsWith('--')) flags[a.slice(2)] = true;
    else rest.push(a);
  }
  return { flags, rest };
}
function readJson(path, command) {
  if (!path) throw new fig.BridgeError('invalid-request', `${command} needs a JSON file path`, { outcome: 'not-started' });
  return JSON.parse(readFileSync(path, 'utf8'));
}
function nodeMajor() { return Number(process.versions.node.split('.')[0]); }
const psError = e => String(e.stderr || e.message).split(/\r?\n/).map(l => l.trim()).find(l => l && !/^(At |\+|CategoryInfo|FullyQualifiedErrorId)/.test(l)) || e.message;

// ---- automatic start (Windows sign-in companion) ----
// The installation folder that starts at sign-in, or null when automatic start is off.
function autostartOwner() {
  try {
    const c = JSON.parse(readFileSync(join(STATE_DIR, 'companion.json'), 'utf8'));
    return c.enabled ? { root: c.root } : null;
  } catch { return null; }
}
export function autostartState() {
  const owner = autostartOwner();
  return !owner ? 'off' : same(owner.root, PROJECT_ROOT) ? 'on' : 'other';
}
async function autostart(on) {
  if (process.platform !== 'win32') throw new Error('Automatic start is available on Windows. On this system, run figma-ultimate start after signing in.');
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', join(PROJECT_ROOT, 'bridge/install-companion.ps1'), '-NodePath', process.execPath, '-StateDirectory', STATE_DIR,
    ...(on ? [] : ['-Uninstall'])], { windowsHide: true, timeout: 20000 }).catch(e => { throw new Error(psError(e)); });
  return stdout.trim();
}

// ---- the figma-ultimate command ----
// A clone set up with npm run setup has no figma-ultimate command, yet every
// next step names it.
export function commandOnPath(name, env = process.env) {
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  return (env.PATH || '').split(delimiter).some(dir => dir && exts.some(ext => existsSync(join(dir, name + ext))));
}
function pathTip() {
  if (!commandOnPath('figma-ultimate') && existsSync(join(PROJECT_ROOT, '.git'))) hint(`To use figma-ultimate in any terminal, run npm install -g . in ${PROJECT_ROOT}`);
}

// ---- where this installation is stored ----
// Windows gives an app installed as a package a private %APPDATA%. What that app, or
// an agent working inside it, installs there exists for that app alone: Figma cannot
// open the manifest and sign-in cannot find the companion, while every check run
// inside the app passes. The plain path hides this; the resolved one names the package.
export function privateStorage(root = PROJECT_ROOT, { platform = process.platform, resolve = realpathSync.native } = {}) {
  if (platform !== 'win32') return null;
  try {
    const path = resolve(root), found = /\\AppData\\Local\\Packages\\([^\\_]+)[^\\]*\\LocalCache\\/i.exec(path);
    return found ? { app: found[1], path } : null;
  } catch { return null; }
}
const HIDDEN_FIX = 'remove it here (npm uninstall -g figma-cli-ultimate), then install it and run figma-ultimate setup in a terminal opened outside that app';
// The refusal for a command that would start, schedule or register such an installation.
// Reading, stopping and uninstalling stay possible.
export function hiddenInstallation(sub, rest = [], hidden = privateStorage()) {
  const exposes = ['setup', 'start', 'restart', 'register'].includes(sub) || (sub === 'autostart' && rest[0] !== 'off');
  if (!hidden || !exposes) return null;
  return new Error(`This installation is in the private storage of the app ${hidden.app} (${hidden.path}). Only that app can see it: Figma cannot load the plugin from it, and a bridge started here stops when the app updates. To fix it, ${HIDDEN_FIX}.`);
}

// ---- what another installation owns ----
// A clone that is being edited beside an installed copy shares that copy's bridge. The
// start at sign-in and the registration in Figma are that copy's too, and moving any of
// them to the clone leaves every open plugin window refused until it is run again. So
// doctor reports them as the other installation's, and a start or a change goes through
// that installation's own command.
const commandOf = root => `node "${join(root, 'bin', 'figma-ultimate.mjs')}"`;
export function ownedElsewhere({ owner = null, running = false, autostartRoot = null, registration: r = null, root = PROJECT_ROOT, exists = existsSync } = {}) {
  const other = typeof autostartRoot === 'string' && !same(autostartRoot, root) ? autostartRoot : null;
  const alive = !!other && exists(join(other, 'bridge', 'start-companion.ps1'));
  // The installation that runs the bridge: the folder a running daemon was started from,
  // else, while no bridge runs, the folder that starts at sign-in.
  const inUse = owner || (alive && !running ? other : null);
  const theirs = !!inUse && !!r?.copies.some(c => same(c.manifestPath, join(inUse, 'plugin', 'manifest.json')));
  return {
    inUse,
    start: inUse ? `start it with the installation that runs it: ${commandOf(inUse)} start` : 'figma-ultimate start',
    use: owner && `for Figma work use that installation: ${commandOf(owner)}. To run this folder's build instead, stop the bridge there first (autostart off, then stop), then run figma-ultimate setup here and the plugin again in each open file`,
    autostart: !other ? null
      : inUse && same(other, inUse) ? { level: 'ok', detail: `on for the installation in ${other}`, fix: null }
      : alive ? { level: 'warn', detail: `on for another installation: ${other}`, fix: `to start this one at sign-in instead: ${commandOf(other)} autostart off, then figma-ultimate autostart on` }
      : { level: 'warn', detail: `set up for an installation that is gone: ${other}`, fix: `delete the shortcut "Figma CLI Ultimate" from the Startup folder (Win+R, shell:startup) and ${join(STATE_DIR, 'companion.json')}, then figma-ultimate autostart on` },
    plugin: !theirs ? null
      : r.registered ? { level: 'warn', detail: `registered twice: from this folder and from the installation in ${inUse}`, fix: `to keep only that one: quit Figma, then ${commandOf(inUse)} register --figma-settings` }
      : { level: 'ok', detail: `registered from the installation in ${inUse}`, fix: null },
  };
}

// ---- connected files ----
export async function connectedFiles(coordinate = fig.coordinate) {
  const status = await coordinate({ op: 'status' });
  return status.workers.filter(w => w.connected);
}
export function pickFile(files, wanted) {
  if (!files.length) throw new fig.BridgeError('plugin-offline', `No Figma file is connected: ${OPEN_PLUGIN}.`, { outcome: 'not-started' });
  let match = files;
  if (wanted) {
    const w = wanted.toLowerCase();
    match = files.filter(f => f.fileKey === wanted);
    if (!match.length) match = files.filter(f => (f.file || '').toLowerCase() === w);
    if (!match.length) match = files.filter(f => (f.file || '').toLowerCase().includes(w));
  }
  if (match.length === 1) return match[0];
  const list = files.map(f => `"${f.file}" (${f.fileKey})`).join(', ');
  throw new fig.BridgeError('ambiguous-file', (wanted ? `No single connected file matches "${wanted}".` : 'Several files are connected; choose one with --file NAME.') + ' Connected: ' + list, { outcome: 'not-started' });
}

// ---- plugin registration ----
async function registerStep({ figmaSettings = false } = {}) {
  if (figmaSettings) {
    try {
      const res = await registerInFigma();
      if (!res.changed) ok('Plugin already registered in Figma');
      else ok('Registered the plugin in Figma' + (res.removed ? ` and removed ${res.removed} stale entr${res.removed === 1 ? 'y' : 'ies'}` : '') + `. Backup: ${res.backup}`);
      return true;
    } catch (e) { bad(e.message); }
  }
  let r = null;
  try { const settings = readFigmaSettings(); r = settings && registration(settings); } catch {}
  if (r?.registered) {
    ok('Plugin registered in Figma');
    if (r.copies.length) hint(`${r.copies.length} other copy registered too. To keep only this one: quit Figma, then figma-ultimate register --figma-settings`);
    return true;
  }
  const copied = await copyToClipboard(MANIFEST_PATH);
  note('Register the plugin in Figma Desktop (once per computer):');
  hint('1. Plugins → Development → Import plugin from manifest…');
  hint('2. Choose ' + MANIFEST_PATH + (copied ? '  (path copied to the clipboard)' : ''));
  if (r?.copies.length) hint(`An older copy is registered from ${r.copies[0].manifestPath}; importing replaces nothing, so remove it in Figma or use --figma-settings.`);
  hint('Or quit Figma and run: figma-ultimate register --figma-settings');
  return false;
}

// ---- waiting for the plugin, approving pairing in the terminal ----
async function waitForPlugin({ timeoutMs = 10 * 60000, announce = true } = {}) {
  let files = await connectedFiles();
  if (files.length) { ok('Connected: ' + quoted(files)); return true; }
  if (announce) note(`Now ${OPEN_PLUGIN}.`);
  hint('Waiting for it to connect… (Ctrl+C stops waiting; the bridge keeps running)');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', () => { rl.close(); console.log(); note('Stopped waiting. The bridge keeps running; run figma-ultimate doctor any time.'); process.exit(130); });
  const answered = new Set(), end = Date.now() + timeoutMs;
  try {
    while (Date.now() < end) {
      for (const r of await fig.coordinate({ op: 'pairing-requests' })) {
        if (answered.has(r.id)) continue;
        answered.add(r.id);
        const reply = await rl.question(`  ${paint(33, '?')} Connect “${r.file}”? The plugin shows ${paint(1, r.challenge)}. Approve only if the numbers match [y/N] `);
        const approve = /^y(es)?$/i.test(reply.trim());
        const { answered: delivered } = await fig.coordinate({ op: 'pairing-answer', id: r.id, approve });
        if (!delivered) note('That request expired; click Connect this computer in the plugin again.');
        else approve ? ok('Approved. This computer is remembered for future files.') : note('Declined.');
      }
      files = await connectedFiles();
      if (files.length) { ok('Connected: ' + quoted(files)); return true; }
      await sleep(1000);
    }
    note('Still not connected after 10 minutes. Run figma-ultimate doctor to see what is missing.');
    return false;
  } finally { rl.close(); }
}

// ---- commands ----
async function setup(flags) {
  heading(`figma-cli-ultimate ${VERSION} · setup`);
  if (nodeMajor() < 20) { bad(`Node.js ${process.versions.node} is too old. Install Node.js 20 or newer.`); process.exitCode = 1; return; }
  ok(`Node.js ${process.versions.node}`);
  const build = stampBuild();
  ok(`Plugin build ${build.pluginBuild.slice(0, 8)}`);
  const previous = await retirePrevious({ log: note });
  if (previous.autostart) ok('Turned off the previous version’s automatic start');
  if (previous.daemon === 'stopped') ok(`Stopped the previous version on port ${PREVIOUS_PORT}`);
  if (previous.daemon === 'other' && previous.folder) {
    note(`An earlier version still runs from ${previous.folder} (port ${PREVIOUS_PORT}); setup turns off only the one in its own folder`);
    hint(`To upgrade that one, run in its folder: ${UPGRADE_IN_PLACE}`);
  } else if (previous.daemon === 'other') note(`Port ${PREVIOUS_PORT} belongs to another program or installation; left it alone`);
  if (previous.migrated.length) ok('Moved pairings and reservations from the previous version');
  try { await start(); ok(`Bridge running on 127.0.0.1:${fig.PORT}`); }
  catch (e) {
    if (e.kind !== 'build-mismatch') throw e;
    await restart(); ok(`Restarted the bridge on 127.0.0.1:${fig.PORT} with this build`);
  }
  if (!flags['no-autostart']) {
    if (process.platform !== 'win32') note('Automatic start is Windows-only for now. After a restart, run figma-ultimate start.');
    else try { await autostart(true); ok('Automatic start is on: the bridge starts when you sign in'); } catch (e) { bad('Automatic start: ' + e.message); }
  }
  await registerStep({ figmaSettings: !!flags['register-figma'] });
  if (flags['no-wait'] || !process.stdin.isTTY) {
    const files = await connectedFiles();
    if (files.length) ok('Connected: ' + quoted(files));
    else { note(`Next: ${OPEN_PLUGIN}.`); hint('Then run figma-ultimate approve to approve it here, or approve the Windows dialog.'); }
    pathTip();
    return;
  }
  if (await waitForPlugin()) {
    console.log();
    note('Ready. Try: figma-ultimate files · figma-ultimate info · figma-ultimate doctor');
  }
  pathTip();
}

async function doctor(flags) {
  const checks = [], add = (level, name, detail, fix = null) => checks.push({ level, name, detail, fix });
  add(nodeMajor() >= 20 ? 'ok' : 'error', 'Node.js', process.versions.node, nodeMajor() >= 20 ? null : 'Install Node.js 20 or newer');
  // Automatic start and the registration below compare paths, so they would pass for a copy nothing else can open.
  const hidden = privateStorage();
  if (hidden) add('error', 'Installation', `only the app ${hidden.app} can see it (${hidden.path})`, HIDDEN_FIX);
  const local = buildIdentity();
  add(local.pluginStamped ? 'ok' : 'error', 'Plugin build', local.pluginStamped ? local.pluginBuild.slice(0, 8) : 'not stamped', local.pluginStamped ? null : 'figma-ultimate build');
  if (previousStatePending()) add('error', 'Previous version', 'its pairings and reservations have not been moved', 'figma-ultimate setup');
  const previous = await previousDaemon(), elsewhere = previous.state === 'other' && previousFolder(previous.info);
  if (previous.state === 'ours') add('warn', 'Previous version', `still running on port ${PREVIOUS_PORT}`, 'figma-ultimate setup');
  if (elsewhere) add('warn', 'Previous version', `still running from ${elsewhere} on port ${PREVIOUS_PORT}`, `in that folder: ${UPGRADE_IN_PLACE}`);
  let settings = null, info = null, failed = null;
  try { settings = readFigmaSettings(); } catch {}
  try { info = await existing(); } catch (e) { failed = e; }
  const r = settings ? registration(settings) : null;
  // Another installation's daemon is shared while the builds match and is never restarted from here.
  const owner = otherInstallation(info), sign = autostartOwner();
  const theirs = ownedElsewhere({ owner, running: !!info, autostartRoot: sign?.root, registration: r });
  let daemon = null;
  if (failed) add('error', 'Bridge', failed.kind === 'unauthorized' ? `port ${fig.PORT} is used by another program` : failed.message, failed.kind === 'unauthorized' ? `stop the program on port ${fig.PORT}` : 'figma-ultimate restart');
  else if (!info) add('error', 'Bridge', 'not running', theirs.start);
  else {
    try { fig.assertDaemon(info, local); daemon = info; add('ok', 'Bridge', `running on 127.0.0.1:${fig.PORT}` + (owner ? ` from ${owner}` : '')); }
    catch {
      if (owner) add('error', 'Bridge', `runs a different build from ${owner}`, theirs.use);
      else add('error', 'Bridge', 'running an older build', 'figma-ultimate restart');
    }
  }
  if (process.platform === 'win32') {
    const a = !sign ? 'off' : same(sign.root, PROJECT_ROOT) ? 'on' : 'other';
    if (hidden && a === 'on') add('error', 'Automatic start', 'on, but Windows cannot find this installation at sign-in');
    else if (a === 'other' && theirs.autostart) add(theirs.autostart.level, 'Automatic start', theirs.autostart.detail, hidden ? null : theirs.autostart.fix);
    else add(a === 'on' ? 'ok' : 'warn', 'Automatic start', a === 'on' ? 'on' : a === 'other' ? 'set up by another installation' : 'off', a === 'on' || hidden ? null : 'figma-ultimate autostart on');
  }
  if (!settings) add('warn', 'Figma Desktop', figmaSettingsPath() ? 'settings not found; is Figma Desktop installed?' : 'not available on this system');
  else {
    if (hidden) add(r.registered ? 'error' : 'warn', 'Plugin in Figma', r.registered ? 'registered, but Figma cannot open this installation' : r.copies.length ? `registered from another folder: ${r.copies[0].manifestPath}` : 'not registered');
    else if (theirs.plugin) add(theirs.plugin.level, 'Plugin in Figma', theirs.plugin.detail, theirs.plugin.fix);
    else add(r.registered ? 'ok' : 'error', 'Plugin in Figma', r.registered ? 'registered' : r.copies.length ? `registered from another folder: ${r.copies[0].manifestPath}` : 'not registered',
      r.registered ? null : `Plugins → Development → Import plugin from manifest… → ${MANIFEST_PATH}`);
    if (r.registered && r.copies.length && !theirs.plugin) add('warn', 'Older plugin copies', `${r.copies.length} also registered`, 'quit Figma, then figma-ultimate register --figma-settings');
  }
  if (daemon) {
    const files = await connectedFiles().catch(() => []);
    add(files.length ? 'ok' : 'warn', 'Connected files', files.length ? quoted(files) : 'none', files.length ? null : OPEN_PLUGIN);
  }
  if (flags.json) { console.log(JSON.stringify({ version: VERSION, port: fig.PORT, stateDirectory: STATE_DIR, checks }, null, 2)); }
  else {
    heading(`figma-cli-ultimate ${VERSION} · doctor`);
    for (const c of checks) {
      (c.level === 'ok' ? ok : c.level === 'warn' ? note : bad)(`${c.name}: ${c.detail}`);
      if (c.fix) hint('→ ' + c.fix);
    }
    console.log();
  }
  process.exitCode = checks.some(c => c.level === 'error') ? 1 : 0;
}

async function status(flags) {
  const daemon = await existing();
  if (!daemon) { if (flags.json) console.log(JSON.stringify({ running: false, port: fig.PORT })); else bad(`Bridge not running on port ${fig.PORT}. Run figma-ultimate start.`); process.exitCode = 1; return; }
  const snapshot = await fig.coordinate({ op: 'status' });
  const files = snapshot.workers.filter(w => w.connected);
  if (flags.json) { console.log(JSON.stringify({ running: true, port: fig.PORT, build: daemon.daemonBuild, files: files.map(f => ({ file: f.file, fileKey: f.fileKey, page: f.page })), highways: snapshot.highways.length, held: snapshot.held }, null, 2)); return; }
  ok(`Bridge on 127.0.0.1:${fig.PORT} · ${files.length ? quoted(files) : 'no files connected'} · ${snapshot.highways.length} highway${snapshot.highways.length === 1 ? '' : 's'}${snapshot.held ? ` · ${snapshot.held} held for review` : ''}`);
}

const SKILL_STATES = { installed: 'installed', updated: 'updated', unchanged: 'up to date', replaced: 'replaced the edited copy', modified: 'edited by hand, left as it is' };
function skills(rest, flags) {
  if (rest[0] !== 'install') {
    (rest[0] ? bad : note)('Use: figma-ultimate skills install [--claude] [--codex] [--user|--project] [--force]');
    hint('Bundled skills: ' + bundledSkills().map(s => s.name).join(', '));
    if (rest[0]) process.exitCode = 1;
    return;
  }
  if (flags.user && flags.project) throw new Error('Choose --user or --project, not both.');
  const both = !flags.claude && !flags.codex;
  const results = installSkills({ claude: both || !!flags.claude, codex: both || !!flags.codex, scope: flags.project ? 'project' : 'user', force: !!flags.force, version: VERSION });
  for (const r of results) {
    (r.state === 'modified' ? bad : ok)(`${r.agent} · ${r.skill}: ${SKILL_STATES[r.state]}  ${paint(90, r.dir)}`);
    if (r.edited?.length) hint('Edited: ' + r.edited.join(', '));
    else if (r.state === 'modified') hint('This folder was not installed by figma-ultimate.');
  }
  if (results.some(r => r.state === 'modified')) { hint('Run again with --force to replace it; the edits are lost.'); process.exitCode = 1; }
  if (results.some(r => ['installed', 'updated', 'replaced'].includes(r.state))) note('New Claude Code and Codex sessions load them.');
}

async function fileCommand(sub, rest, flags) {
  switch (sub) {
    case 'files': return (await connectedFiles()).map(f => ({ file: f.file, fileKey: f.fileKey, page: f.page, pageId: f.pageId, busy: !!f.current, needsReview: !!f.quarantine }));
    case 'workers': return fig.coordinate({ op: 'status' });
    case 'lanes': return fig.coordinate({ op: 'lanes' });
    case 'highways': return fig.post({ action: 'highway', cmd: { op: 'list' } });
    case 'health': return fig.health();
    case 'diagnostics': {
      const out = { local: buildIdentity(), daemon: await fig.diagnostics(), node: process.version, stateDirectory: STATE_DIR };
      // Figma's own processes: find the one that grows before blaming the bridge for memory.
      if (process.platform === 'win32') {
        try {
          const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
            'Get-Process Figma -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,WorkingSet64,PrivateMemorySize64 | ConvertTo-Json -Compress'], { windowsHide: true, timeout: 5000 });
          out.figmaProcesses = stdout.trim() ? [].concat(JSON.parse(stdout)) : [];
        } catch (e) { out.figmaProcessError = e.message; }
      }
      return out;
    }
    case 'pair': return fig.coordinate({ op: 'pair' });
  }
  const target = pickFile(await connectedFiles(), flags.file || process.env.FIGMA_ULTIMATE_FILE);
  const coordination = { workerId: target.workerId, sessionEpoch: target.sessionEpoch, fileKey: target.fileKey };
  const run = (command, timeoutMs) => fig.cmd(command, timeoutMs, { coordination });
  switch (sub) {
    case 'ping': case 'info': return run({ op: sub });
    case 'pages': return run({ op: 'page', action: 'list' });
    case 'find': return run({ op: 'find', name: rest[0] || '' });
    case 'tree':
      if (!rest[0]) throw new fig.BridgeError('invalid-request', 'tree needs a node id', { outcome: 'not-started' });
      return run({ op: 'tree', id: rest[0], depth: 4 });
    case 'cancel': return run({ op: 'cancel', ...(rest[0] ? { id: rest[0] } : {}) });
    case 'remove':
      if (!rest.length) throw new fig.BridgeError('invalid-request', 'remove needs one or more node ids', { outcome: 'not-started' });
      return run({ op: 'remove', ids: rest });
    case 'page':
      if (rest[0] !== 'delete' || !rest[1] || rest.length > 2) throw new fig.BridgeError('invalid-request', 'Use: figma-ultimate page delete <pageId>', { outcome: 'not-started' });
      // A heavy page is loaded before it goes, and so is its neighbour when it is the open one.
      return run({ op: 'page', action: 'delete', id: rest[1] }, 120000);
    case 'children': {
      const kids = await run({ op: 'children', ...(rest[0] ? { prefix: rest[0] } : {}) }, 120000), seen = new Map();
      for (const k of kids) seen.set(k.name, (seen.get(k.name) || 0) + 1);
      return { count: kids.length, duplicates: [...seen].filter(([, n]) => n > 1).map(([name, n]) => ({ name, n })), children: kids };
    }
    case 'export': {
      const res = await run({ op: 'exportImage', id: rest[0], scale: 2 }, 90000);
      const dest = rest[1] || `figma-${String(rest[0] || 'selection').replace(/[:;]/g, '-')}.png`;
      writeFileSync(dest, Buffer.from(res.base64, 'base64'));
      return { saved: dest, id: res.id, name: res.name };
    }
    case 'send': {
      const input = readJson(rest[0], 'send');
      return Array.isArray(input) ? fig.cmdBatch(input, undefined, { coordination }) : run(input);
    }
    case 'layout': {
      const { specs, spec, pageId, label } = readJson(rest[0], 'layout');
      return fig.createLayout(specs || spec, { fileKey: target.fileKey, pageId, label, agentId: 'figma-ultimate' });
    }
  }
  return undefined;
}

export async function main(args = process.argv.slice(2)) {
  const [sub = 'help', ...more] = args, { flags, rest } = parse(more);
  try {
    if (sub === 'help' || sub === '--help' || sub === '-h' || flags.help) { console.log(HELP); return; }
    if (sub === 'version' || sub === '--version' || sub === '-v') { console.log(VERSION); return; }
    const refusal = hiddenInstallation(sub, rest);
    if (refusal) throw refusal;
    if (sub === 'setup') return await setup(flags);
    if (sub === 'doctor') return await doctor(flags);
    if (sub === 'status') return await status(flags);
    if (sub === 'build') { const b = stampBuild(); ok(`Plugin build ${b.pluginBuild.slice(0, 8)} · daemon build ${b.daemonBuild.slice(0, 8)}`); return; }
    if (sub === 'start') { await start(); ok(`Bridge running on 127.0.0.1:${fig.PORT}`); return; }
    if (sub === 'stop') { const r = await stop(); r.stopped ? ok('Bridge stopped') : note('Bridge was not running'); return; }
    if (sub === 'restart') { await restart(); ok(`Bridge restarted on 127.0.0.1:${fig.PORT}. Reopen the plugin in each file if it shows a build mismatch.`); return; }
    if (sub === 'autostart') {
      const on = rest[0] !== 'off';
      if (!['on', 'off', undefined].includes(rest[0])) throw new Error('Use: figma-ultimate autostart on|off');
      ok(await autostart(on)); return;
    }
    if (sub === 'register') { await registerStep({ figmaSettings: !!flags['figma-settings'] }); return; }
    if (sub === 'approve') { await waitForPlugin({ announce: false }); return; }
    if (sub === 'skills') { skills(rest, flags); return; }
    if (sub === 'uninstall') {
      if (process.platform === 'win32' && autostartState() === 'on') ok(await autostart(false));
      const r = await stop(); r.stopped ? ok('Bridge stopped') : note('Bridge was not running');
      note('To remove the plugin: Figma → Plugins → Development → Manage plugins in development → Remove.');
      note('To remove the command: npm uninstall -g figma-cli-ultimate');
      hint(`Settings and pairings stay in ${STATE_DIR}; delete that folder to forget them.`);
      return;
    }
    const out = await fileCommand(sub, rest, flags);
    if (out === undefined) { console.error(`Unknown command "${sub}".\n`); console.log(HELP); process.exitCode = 1; return; }
    console.log(JSON.stringify(out, null, 2));
  } catch (e) {
    // The outcome says what a caller may do next: only not-started and rolled-back may be retried.
    console.error(paint(31, '✗ ') + [e.message + (e.kind ? ` [${e.kind}]` : ''), e.outcome && `outcome: ${e.outcome}`, e.requestId && `request: ${e.requestId}`].filter(Boolean).join(' · '));
    if (e.kind === 'daemon-down') console.error('  The bridge is not running. Run figma-ultimate setup (first time) or figma-ultimate start.');
    if (e.details) console.error(JSON.stringify(e.details, null, 2));
    if (e.results) console.error(JSON.stringify(e.results.map((r, index) => ({ index, success: r.success,
      created: r.result?.created?.map(n => ({ id: n.id, name: n.name })), variable: r.result?.variableId ? r.result : undefined,
      error: r.error, kind: r.kind, outcome: r.outcome, details: r.details })), null, 2));
    process.exitCode = 1;
  }
}
