#!/usr/bin/env node
// Regenerates the README images with headless Chrome or Edge:
//   - console-*.png   →  docs/images/: the real plugin/ui.html, driven by console-stub.js with sample data
//   - diagrams/*.svg  →  docs/images/<name>.png (including the illustrated cover)
// No daemon, plugin or network connection is involved. Run: npm run docs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..'), images = join(here, 'images');
const browser = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && existsSync(p));
if (!browser) throw new Error('Set CHROME_PATH to a Chrome or Edge executable.');

function shot(url, [width, height], out, scale, extra = []) {
  execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--disable-background-networking',
    `--user-data-dir=${profile}`, `--force-device-scale-factor=${scale}`, ...extra,
    `--window-size=${width},${height}`, '--virtual-time-budget=5000', `--screenshot=${out}`, url], { stdio: 'pipe', timeout: 60000 });
  console.log('wrote', out);
}

const only = process.argv.slice(2);
const wanted = name => !only.length || only.some(o => name.includes(o));

// A Figma-like window around the plugin iframe; `canvas` adds a canvas behind it.
const FRAME = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;font:12px "Segoe UI",Inter,sans-serif;background:#ececf0}
body.canvas{background:#e7e8e7 radial-gradient(#c8caca 1px,transparent 1px) 0 0/16px 16px}
.art{position:absolute;left:52%;top:32px;width:274px;height:126px;background:#18232a;border-radius:16px;color:white;padding:22px 24px;box-sizing:border-box;font-size:24px;font-weight:600}.art small{display:block;margin-top:8px;font-size:15px;font-weight:400;color:#d1dedf}
.win{position:absolute;z-index:2;left:20px;top:20px;background:#fff;border-radius:12px;box-shadow:0 10px 30px #0003,0 0 0 .5px #0004;overflow:hidden}
.bar{height:40px;display:flex;align-items:center;justify-content:space-between;padding:0 14px;font-weight:600;color:#1c1c1e;border-bottom:1px solid #e6e6e6}
iframe{display:block;border:0}</style></head><body><div class="win" id="win"><div class="bar"><span>figma-cli-ultimate</span><span>✕</span></div><iframe id="f"></iframe></div><script>
const p=Object.fromEntries(new URLSearchParams(location.hash.slice(1))),f=document.getElementById('f'),win=document.getElementById('win');
f.style.width=p.w+'px';f.style.height=p.h+'px';
if(p.canvas==='1'){document.body.className='canvas';
  const card=document.createElement('div');card.className='art';card.innerHTML='Hello, Figma<small>Created from the terminal.</small>';document.body.append(card);
  win.style.top=(innerHeight-(+p.h+40)-20)+'px';}
f.src='ui.html#'+p.scene;</script></body></html>`;

// Small views get a Figma-like window (and the banner a canvas behind it). Console views
// are captured directly at the console's size: the scroll position only settles reliably
// in a top-level page.
const scenes = [
  { name: 'console-banner', window: [400, 40], page: [760, 320], canvas: true, scene: 'mode=stealth' },
  { name: 'console-pairing', window: [440, 320], page: [480, 404], scene: 'mode=compact&pairing=1' },
  { name: 'console-compact', window: [396, 340], page: [436, 424], scene: 'mode=compact' },
  { name: 'console-overview', page: [1060, 904], scene: 'mode=console&tab=overview' },
  { name: 'console-highways', page: [1060, 904], scene: 'mode=console&tab=highways&scroll=section-title' },
  { name: 'console-workers', page: [1060, 778], scene: 'mode=console&tab=workers&scroll=section-title' },
  { name: 'console-dispatch', page: [1060, 778], scene: 'mode=console&tab=queue&scroll=section-title' },
  { name: 'console-resources', page: [1060, 778], scene: 'mode=console&tab=resources&scroll=section-title' },
  { name: 'console-canvas-map', page: [1060, 904], scene: 'mode=console&tab=zones&file=all&scroll=section-title' },
  { name: 'console-timeline', page: [1060, 480], scene: 'mode=console&tab=timeline&scroll=section-title' },
  { name: 'console-activity', page: [1060, 904], scene: 'mode=console&tab=activity&scroll=section-title' },
  { name: 'console-close-dialog', page: [1060, 904], scene: 'mode=console&tab=overview&dialog=close' },
  { name: 'console-signal', page: [1060, 904], scene: 'mode=console&tab=overview&theme=signal&scroll=section-title' },
  { name: 'console-dark', page: [1060, 904], scene: 'mode=console&tab=overview&appearance=dark' },
  { name: 'console-ios-blue', page: [1060, 778], scene: 'mode=console&tab=overview&theme=ios-blue&appearance=dark&scroll=section-title' },
].filter(s => wanted(s.name));

const profile = mkdtempSync(join(tmpdir(), 'figma-cli-docs-chrome-'));
try {
  if (scenes.length) renderConsole();
  renderDiagrams();
} finally {
  rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
}

function renderConsole() {
  const work = mkdtempSync(join(tmpdir(), 'figma-cli-docs-'));
  try {
    const stub = readFileSync(join(here, 'console-stub.js'), 'utf8');
    writeFileSync(join(work, 'ui.html'), readFileSync(join(root, 'plugin/ui.html'), 'utf8').replace('<head>', '<head><script>' + stub + '</script>'));
    writeFileSync(join(work, 'frame.html'), FRAME);
    for (const s of scenes) {
      const url = s.window ? pathToFileURL(join(work, 'frame.html')).href + `#w=${s.window[0]}&h=${s.window[1]}&canvas=${s.canvas ? 1 : 0}&scene=${encodeURIComponent(s.scene)}`
        : pathToFileURL(join(work, 'ui.html')).href + '#' + s.scene;
      // Same bytes on every run: reduced motion is the console's supported static state (no
      // stripe, marching-border or beacon phase), and whole-tile raster keeps the half-pixel
      // card rings from depending on which part of a tile the last sample repainted.
      shot(url, s.page, join(images, s.name + '.png'), 1.5, ['--force-prefers-reduced-motion', '--disable-partial-raster']);
    }
  } finally { if (process.env.KEEP_DOCS_WORK) console.log('kept', work); else rmSync(work, { recursive: true, force: true }); }
}

function renderDiagrams() {
  const dir = join(here, 'diagrams');
  for (const file of readdirSync(dir).filter(f => f.endsWith('.svg') && wanted(f))) {
    const svg = readFileSync(join(dir, file), 'utf8');
    const [, width, height] = svg.match(/width="(\d+)" height="(\d+)"/);
    const scale = Number(svg.match(/data-scale="([\d.]+)"/)?.[1] ?? 2);
    shot(pathToFileURL(join(dir, file)).href, [+width, +height], join(images, file.replace(/\.svg$/, '.png')), scale, ['--default-background-color=00000000']);
  }
}
