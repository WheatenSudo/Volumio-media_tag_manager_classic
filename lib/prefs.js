'use strict';

const fs = require('fs');
const path = require('path');

const COLUMN_KEYS = ['name', 'folder', 'discnumber', 'tracknumber', 'title', 'artist', 'albumartist', 'album', 'date', 'genre', 'format'];
const MIN_WIDTH = 40;
const MAX_WIDTH = 1200;

/** Keep only known columns with a sensible pixel width. */
function sanitizeColumns(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  COLUMN_KEYS.forEach((key) => {
    const raw = input[key];
    if (typeof raw !== 'number' && !(typeof raw === 'string' && raw.trim() !== '')) return; // not null, '' or booleans
    const n = Math.round(Number(raw));
    if (Number.isFinite(n)) out[key] = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, n));
  });
  return out;
}

/**
 * Small settings kept next to the plugin's configuration (the column widths of the file list).
 * With no file the values live in memory only.
 */
class Prefs {
  constructor(file) {
    this.file = file || null;
    this.data = null;
    this.queue = Promise.resolve();
  }

  _serialise(task) {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  async _load() {
    if (this.data) return this.data;
    let parsed = {};
    if (this.file) {
      try {
        parsed = JSON.parse(await fs.promises.readFile(this.file, 'utf8'));
      } catch (err) {
        parsed = {};
      }
    }
    this.data = { columns: sanitizeColumns(parsed.columns) };
    return this.data;
  }

  get() {
    return this._serialise(async () => {
      const data = await this._load();
      return { columns: Object.assign({}, data.columns) };
    });
  }

  /** patch: { columns } where an empty object resets all widths. */
  set(patch) {
    return this._serialise(async () => {
      const data = await this._load();
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'columns')) data.columns = sanitizeColumns(patch.columns);
      if (this.file) {
        await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
        const tmp = this.file + '.tmp';
        await fs.promises.writeFile(tmp, JSON.stringify(data));
        await fs.promises.rename(tmp, this.file);
      }
      return { columns: Object.assign({}, data.columns) };
    });
  }
}

module.exports = { Prefs, sanitizeColumns, COLUMN_KEYS, MIN_WIDTH, MAX_WIDTH };
