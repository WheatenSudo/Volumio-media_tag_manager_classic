'use strict';

// The Node side of the library index: the background scan, the answers and the updates after saving.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { LibraryIndex } = require('../lib/library');
const { makeLibrary, SCRIPT, FAKE_READER } = require('./helpers/libfixture');

process.env.MTM_TAGTOOL = FAKE_READER; // the scan processes inherit it

const GOOD = { artist: 'Band', album: 'Album', albumartist: 'Band', date: '1999', genre: 'Rock' };
const quiet = () => ({ lines: [], info(m) { this.lines.push(['info', m]); }, warn(m) { this.lines.push(['warn', m]); }, error(m) { this.lines.push(['error', m]); } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(check, ms) {
  const until = Date.now() + (ms || 15000);
  while (Date.now() < until) {
    if (await check()) return;
    await sleep(40);
  }
  throw new Error('timed out');
}

function make(lib, extra) {
  const logger = quiet();
  const index = new LibraryIndex(Object.assign({ script: SCRIPT, dbFile: lib.db, getRoots: () => [lib.root], logger }, extra || {}));
  index.testLogger = logger;
  return index;
}

function small() {
  const lib = makeLibrary('libnode-');
  lib.track('A/01 One.flac', Object.assign({ title: 'One', tracknumber: '1' }, GOOD));
  lib.track('A/02 Two.flac', Object.assign({ title: '02 - Two', tracknumber: '2' }, GOOD));
  lib.image('A/folder.jpg', 100);
  return lib;
}

test('before the first scan there is no database and no error', async () => {
  const lib = small();
  const index = make(lib);
  const status = await index.status();
  assert.deepStrictEqual([status.tracks, status.hasIndex, status.job.running], [0, false, false]);
  assert.deepStrictEqual(await index.summary(), {});
  const result = await index.query({ id: 'missing_artist' });
  assert.deepStrictEqual([result.total, result.rows.length], [0, 0]);
  await index.refresh({ items: [{ path: lib.abs('A/01 One.flac') }] }); // nothing to update yet
  assert.strictEqual(fs.existsSync(lib.db), false);
  assert.ok((await index.queries()).length >= 16);
  assert.strictEqual((await index.queries()), (await index.queries()), 'the list of checks is kept');
});

test('a scan runs in the background and reports what it did', async () => {
  const lib = small();
  const index = make(lib);
  const job = index.startScan();
  assert.strictEqual(job.running, true);
  await waitFor(() => !index.jobState().running);
  const done = index.jobState();
  assert.deepStrictEqual([done.status, done.result.scanned, done.result.changed, done.error], ['finished', 2, 2, null]);
  const status = await index.status();
  assert.deepStrictEqual([status.tracks, status.folders, status.hasIndex, status.lastScan.status], [2, 1, true, 'finished']);
  assert.deepStrictEqual((await index.query({ id: 'titles_suspect' })).rows.map((r) => r.name), ['02 Two.flac']);
  assert.deepStrictEqual(Object.keys(await index.summary()).length, (await index.queries()).length);
  assert.ok(index.testLogger.lines.some(([, m]) => /library scan finished: 2 files, 2 read, 0 removed/.test(m)));
});

test('only one scan at a time, and a scan can be stopped', async () => {
  const lib = makeLibrary('libnode-slow-');
  for (let i = 0; i < 300; i++) lib.raw(`S/${String(i).padStart(3, '0')}.flac`, 'SLOW');
  const index = make(lib);
  assert.strictEqual(index.stopScan(), false, 'nothing to stop yet');
  index.startScan();
  assert.throws(() => index.startScan(), /already running/);
  await waitFor(() => index.jobState().phase === 'read');
  await sleep(300);
  assert.strictEqual(index.stopScan(), true);
  assert.strictEqual(index.jobState().stopping, true);
  await waitFor(() => !index.jobState().running);
  const job = index.jobState();
  assert.strictEqual(job.status, 'cancelled');
  assert.ok(job.result.changed > 0 && job.result.changed < 300);
  assert.strictEqual((await index.status()).tracks, job.result.changed, 'what was read is kept');
  index.startScan();                                          // and the next scan carries on
  await waitFor(() => !index.jobState().running, 60000);
  assert.strictEqual((await index.status()).tracks, 300);
});

test('scans that cannot run say why', async () => {
  const lib = small();
  assert.throws(() => make(lib, { getRoots: () => [] }).startScan(), /No music folders/);

  const missing = make(lib, { python: '/nonexistent/python3' });
  missing.startScan();
  await waitFor(() => !missing.jobState().running);
  assert.strictEqual(missing.jobState().status, 'failed');
  assert.match(missing.jobState().error, /ENOENT|nonexistent/);

  const crash = path.join(lib.base, 'crash.py');
  fs.writeFileSync(crash, 'import sys\nsys.stderr.write("boom\\n")\nsys.exit(3)\n');
  const broken = make(lib, { script: crash });
  broken.startScan();
  await waitFor(() => !broken.jobState().running);
  assert.strictEqual(broken.jobState().status, 'failed');
  assert.match(broken.jobState().error, /ended unexpectedly \(exit 3\): boom/);
  assert.ok(broken.testLogger.lines.some(([level]) => level === 'error'));
});

test('a scan that did not finish is reported as interrupted', async () => {
  const lib = small();
  const index = make(lib);
  index.startScan();
  await waitFor(() => !index.jobState().running);
  spawnSync('python3', ['-c', `import sqlite3; c = sqlite3.connect(${JSON.stringify(lib.db)}); c.execute("UPDATE scans SET status='running'"); c.commit()`]);
  const fresh = make(lib); // a new plugin start: no job is running
  assert.strictEqual((await fresh.status()).lastScan.status, 'interrupted');
});

test('refresh keeps the index current, one file at a time, and never throws', async () => {
  const lib = small();
  const index = make(lib);
  index.startScan();
  await waitFor(() => !index.jobState().running);
  lib.track('A/02 Two.flac', Object.assign({ title: 'Two', tracknumber: '2' }, GOOD));
  await index.refresh({ items: [{ path: lib.abs('A/02 Two.flac'), readPath: lib.abs('A/02 Two.flac') }] });
  assert.strictEqual((await index.query({ id: 'titles_suspect' })).total, 0);
  // several refreshes in a row are done one after the other
  const calls = [1, 2, 3].map((n) => {
    lib.track(`A/0${n} N.flac`, Object.assign({ title: 'N' + n }, GOOD));
    return index.refresh({ items: [{ path: lib.abs(`A/0${n} N.flac`) }] });
  });
  await Promise.all(calls);
  assert.strictEqual((await index.status()).tracks, 5);
  // a failing helper is only logged
  const failing = make(lib, { script: path.join(lib.base, 'missing.py') });
  await failing.refresh({ items: [{ path: lib.abs('A/01 One.flac') }] });
  assert.ok(failing.testLogger.lines.some(([level, m]) => level === 'warn' && /not updated/.test(m)));
});

test('stop ends a running scan and refuses new work', async () => {
  const lib = makeLibrary('libnode-stop-');
  for (let i = 0; i < 200; i++) lib.raw(`S/${i}.flac`, 'SLOW');
  const index = make(lib);
  index.startScan();
  await waitFor(() => index.jobState().phase === 'read');
  index.stop();
  await waitFor(() => !index.jobState().running);
  assert.throws(() => index.startScan(), /stopped/);
  await assert.rejects(index.status(), /stopped|exit|no output/);
});

test('a running scan tells which file it is on and how long it has been quiet', async () => {
  const lib = makeLibrary('libnode-current-');
  for (let i = 0; i < 200; i++) lib.raw(`S/${String(i).padStart(3, '0')}.flac`, 'SLOW');
  const index = make(lib);
  index.startScan();
  await waitFor(() => index.jobState().current);
  const running = index.jobState();
  assert.match(running.current, /S\/\d+\.flac$/);
  assert.ok(Number.isInteger(running.idleSeconds) && running.idleSeconds >= 0);
  index.stopScan();
  await waitFor(() => !index.jobState().running);
  assert.strictEqual(index.jobState().idleSeconds, 0);
});

test('when the scan process crashes, the reason is in the job and in the log', async () => {
  const lib = makeLibrary('libnode-crash-');
  lib.raw('A/01.flac', 'CRASH');
  const index = make(lib);
  index.startScan();
  await waitFor(() => !index.jobState().running);
  const job = index.jobState();
  assert.strictEqual(job.status, 'failed');
  assert.match(job.error, /GeneratorExit: this is not an Exception/);
  assert.ok(index.testLogger.lines.some(([level, m]) => level === 'error' && /Traceback|GeneratorExit/.test(m)));
  assert.strictEqual((await index.status()).lastScan.status, 'failed');
});
