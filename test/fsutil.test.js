'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fsu = require('../lib/fsutil');
const batch = require('../lib/batch');
const { isAllowedHost } = require('../lib/server');

test('parseRoots normalises, dedupes and drops "/"', () => {
  assert.deepStrictEqual(fsu.parseRoots('/mnt/NAS, /media/ ,/mnt/NAS,/'), ['/mnt/NAS', '/media']);
});

test('resolveSafe blocks traversal and symlink escapes', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-'));
  const root = path.join(base, 'music');
  const outside = path.join(base, 'secret');
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(root, 'a.mp3'), 'x');
  fs.symlinkSync(outside, path.join(root, 'link'));
  assert.strictEqual(await fsu.resolveSafe([root], path.join(root, 'a.mp3')), path.join(root, 'a.mp3'));
  await assert.rejects(fsu.resolveSafe([root], root + '/../secret'), { status: 403 });
  await assert.rejects(fsu.resolveSafe([root], path.join(root, 'link')), { status: 403 });
  await assert.rejects(fsu.resolveSafe([root], '/etc/passwd'), { status: 403 });
  await assert.rejects(fsu.resolveSafe([root], path.join(root, 'missing.mp3')), { status: 404 });
});

test('parsePattern extracts tags from file names', () => {
  assert.deepStrictEqual(
    fsu.parsePattern('%tracknumber - %artist - %title', '07 - Some Band - A Song - Live.flac'.replace('07', '07')),
    { tracknumber: '07', artist: 'Some Band', title: 'A Song - Live' }
  );
  assert.strictEqual(fsu.parsePattern('%tracknumber - %title', 'no-match.mp3'), null);
  assert.deepStrictEqual(fsu.parsePattern('%ignore_ - %title', 'x.mp3'), null);
});

test('formatPattern pads numbers, sanitises and reports missing tags', () => {
  assert.strictEqual(fsu.formatPattern('%tracknumber - %title', { tracknumber: '3/12', title: 'AC/DC: Live?' }), '03 - AC_DC_ Live_');
  assert.strictEqual(fsu.formatPattern('%tracknumber - %title', { title: 'x' }), null);
  assert.strictEqual(fsu.formatPattern('%bogus', { title: 'x' }), null);
});

test('sanitizeTags keeps known fields and maps empty to null', () => {
  assert.deepStrictEqual(
    fsu.sanitizeTags({ title: ' Hi\u0000 ', album: '', evil: 'x', artist: 5, genre: null }),
    { title: 'Hi', album: null, genre: null }
  );
});

test('batch.compute applies operations and reports only real changes', () => {
  const tracks = [
    { path: '/a/1.mp3', name: '1.mp3', tags: { title: ' One ', album: 'Old' } },
    { path: '/a/2.mp3', name: '2.mp3', tags: { title: 'Two', album: 'Old' } }
  ];
  const plan = batch.compute(tracks, {
    trim: true, set: { album: 'New' }, autoNumber: { start: 5, total: true },
    replace: { field: 'title', find: 'o', with: '0', regex: false }
  });
  assert.deepStrictEqual(plan[0].changes, { title: 'One'.replace('o', '0'), album: 'New', tracknumber: '5/2' });
  assert.deepStrictEqual(plan[1].changes, { title: 'Tw0', album: 'New', tracknumber: '6/2' });
  assert.throws(() => batch.compute(tracks, { replace: { field: 'title', find: '(', regex: true } }), { status: 400 });
});

test('isAllowedHost rejects public names (DNS rebinding)', () => {
  assert.ok(isAllowedHost('192.168.1.20:3456'));
  assert.ok(isAllowedHost('volumio.local:3456'));
  assert.ok(isAllowedHost('volumio'));
  assert.ok(isAllowedHost('[::1]:3456'));
  assert.ok(!isAllowedHost('evil.example.com'));
  assert.ok(!isAllowedHost(undefined));
});
