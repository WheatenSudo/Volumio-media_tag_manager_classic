'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { Prefs, sanitizeColumns } = require('../lib/prefs');
const { TagServer } = require('../lib/server');
const { Journal } = require('../lib/journal');

test('sanitizeColumns keeps known columns and clamps the width', () => {
  assert.deepStrictEqual(
    sanitizeColumns({ title: 300.4, artist: 5, album: 99999, bogus: 100, genre: 'wide', date: null }),
    { title: 300, artist: 40, album: 1200 }
  );
  assert.deepStrictEqual(sanitizeColumns(undefined), {});
});

test('Prefs survive a restart (a new instance reads the same file) and can be reset', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-')), 'sub', 'prefs.json');
  const first = new Prefs(file);
  assert.deepStrictEqual(await first.get(), { columns: {} });
  await first.set({ columns: { title: 321, bogus: 1 } });
  const second = new Prefs(file); // as after a reboot
  assert.deepStrictEqual(await second.get(), { columns: { title: 321 } });
  await second.set({ columns: {} });
  assert.deepStrictEqual(await new Prefs(file).get(), { columns: {} });
  fs.writeFileSync(file, '{ broken');
  assert.deepStrictEqual(await new Prefs(file).get(), { columns: {} });
});

test('the API stores column widths, also in read-only mode', async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-'));
  const prefsFile = path.join(base, 'prefs.json');
  const make = () => new TagServer({
    getConfig: () => ({ roots: [base], readOnly: true }), tags: {}, journal: new Journal(path.join(base, 'j.json')),
    logger: { info() {}, warn() {}, error() {} }, webDir: path.join(__dirname, '..', 'web'), prefs: new Prefs(prefsFile)
  });
  const call = (port, method, body) => new Promise((resolve, reject) => {
    const req = http.request({ port, method, path: '/api/prefs', headers: body ? { 'Content-Type': 'application/json', 'X-TagManager': '1' } : {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString()) }));
    });
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });

  let server = make();
  await server.start(0);
  let port = server.server.address().port;
  assert.deepStrictEqual((await call(port, 'GET')).json, { columns: {} });
  assert.deepStrictEqual((await call(port, 'POST', { columns: { title: 400, album: 10 } })).json, { columns: { title: 400, album: 40 } });
  await server.stop();

  server = make(); // restart
  await server.start(0);
  port = server.server.address().port;
  t.after(() => server.stop());
  assert.deepStrictEqual((await call(port, 'GET')).json, { columns: { title: 400, album: 40 } });
});
