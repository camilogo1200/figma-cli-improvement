import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { ensureAvailable } from '../bridge/companion.mjs';
import { stop, otherInstallation } from '../bridge/launcher.mjs';

test('stop and restart leave another installation\'s daemon alone', async () => {
  const live = join('installed', 'figma-cli-ultimate'), checkout = join('repositories', 'checkout');
  const daemon = { mode: 'plugin', daemonBuild: 'released', protocol: 4, root: join(live, 'src') };
  const sent = [];
  // From the checkout: refused before anything is sent, even with nothing connected.
  await assert.rejects(stop({ root: checkout, waitMs: 0, inspect: async () => daemon, send: async (...call) => { sent.push(call); } }),
    error => error.message.includes('another installation: ' + live) && !error.kind);
  assert.equal(sent.length, 0);
  assert.equal(otherInstallation(daemon, checkout), live);
  // From the installation itself: asked to stop, with its own build.
  let running = true;
  const stopped = await stop({ root: live, waitMs: 0, inspect: async () => running ? daemon : null,
    send: async (path, options) => { sent.push([path, options.payload]); running = false; } });
  assert.deepEqual(stopped, { stopped: true });
  assert.deepEqual(sent, [['/shutdown', { expectedRoot: daemon.root, expectedDaemonBuild: 'released', protocol: 4 }]]);
  assert.equal(otherInstallation(daemon, live), null);
  // Busy work still refuses in its own folder, and a daemon that is not running is not an error.
  await assert.rejects(stop({ root: live, waitMs: 0, inspect: async () => ({ ...daemon, busy: true }), send: async () => {} }), /Work is active/);
  assert.deepEqual(await stop({ root: checkout, inspect: async () => null }), { stopped: false });
});

test('companion starts only a missing daemon, never replaces a wrong build or active checkout', async () => {
  const local = { root: 'this-checkout', daemonBuild: 'current', protocol: 4 };
  let launches = 0;
  const launch = async () => { launches++; };
  assert.equal((await ensureAvailable({ local, launch, inspect: async () => { throw Object.assign(Error('Offline'), { kind: 'daemon-down' }); } })).status, 'ready');
  assert.equal(launches, 1);
  assert.equal((await ensureAvailable({ local, launch, inspect: async () => ({ ...local, mode: 'plugin', busy: true }) })).status, 'ready');
  assert.equal((await ensureAvailable({ local, launch, inspect: async () => ({ ...local, daemonBuild: 'old', mode: 'plugin' }) })).status, 'attention');
  assert.equal((await ensureAvailable({ local, launch, inspect: async () => { throw Error('Permission denied'); } })).status, 'attention');
  assert.equal(launches, 1);
});
