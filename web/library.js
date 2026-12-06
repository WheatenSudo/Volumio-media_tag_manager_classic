'use strict';

/* Library check: the index of all music files (a SQLite database on this device) and the checks on it.
   Loaded after app.js, which provides state, h(), api(), toast(), guard(), load(), render() and the list. */

const LIB_PAGE = 200;
const LIB_MAX_IN_LIST = 5000;

const lib = {
  open: false, status: null, queries: [], counts: {}, current: null, params: {}, timer: null, running: null
};

const libFmt = (n) => Number(n || 0).toLocaleString();

function libWhen(seconds) {
  return seconds ? new Date(seconds * 1000).toLocaleString() : '';
}

function libDuration(from, to) {
  const s = Math.max(0, Math.round((to || from) - from));
  if (s < 90) return s + ' seconds';
  if (s < 5400) return Math.round(s / 60) + ' minutes';
  return (s / 3600).toFixed(1) + ' hours';
}

/** A folder path without the music folder in front of it. */
function libRelative(folder, root) {
  if (root && folder.startsWith(root)) return folder.slice(root.length).replace(/^\//, '') || root;
  return folder;
}

/** parent.append that leaves out null, undefined and false: the browser's own append would print the word "null". */
function libAppend(parent, ...kids) {
  kids.flat().forEach((kid) => {
    if (kid !== null && kid !== undefined && kid !== false) parent.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  });
}

// ------------------------------------------------------------------ the panel

function libBuildShell() {
  $('#libpanel').replaceChildren(
    h('div', { class: 'libhead' },
      h('h2', {}, 'Library check'),
      h('span', { class: 'hint' }, 'Find tracks and folders that need attention, in the whole library at once.'),
      h('button', { class: 'libclose', onclick: libClose }, 'Close')),
    h('div', { id: 'libstatus', class: 'libstatus' }),
    h('div', { class: 'libbody' },
      h('nav', { id: 'libchecks', class: 'libchecks', 'aria-label': 'Checks' }),
      h('section', { id: 'libresults', class: 'libresults', 'aria-label': 'Results' })));
}

async function libOpen() {
  lib.open = true;
  const panel = $('#libpanel');
  panel.style.top = Math.round($('header').getBoundingClientRect().bottom) + 'px';
  panel.hidden = false;
  libBuildShell();
  libRenderStatus();
  try {
    const [queries, status] = await Promise.all([api('/api/library/queries'), api('/api/library/status')]);
    lib.queries = queries.queries;
    lib.status = status;
  } catch (err) {
    toast(err.message, 'error');
  }
  libRenderStatus();
  libRenderChecks();
  libRenderResults();
  libLoadCounts();
  libPoll();
}

function libClose() {
  lib.open = false;
  clearInterval(lib.timer);
  lib.timer = null;
  $('#libpanel').hidden = true;
}

async function libLoadCounts() {
  try {
    lib.counts = (await api('/api/library/summary')).counts || {};
  } catch (err) {
    lib.counts = {};
  }
  if (lib.open) libRenderChecks();
}

function libPoll() {
  clearInterval(lib.timer);
  lib.timer = null;
  if (!lib.open || !lib.status || !lib.status.job || !lib.status.job.running) return;
  lib.timer = setInterval(async () => {
    try {
      lib.status = await api('/api/library/status');
      lib.lostContact = false;
    } catch (err) {
      lib.failures = (lib.failures || 0) + 1;
      if (lib.failures >= 3) {
        lib.lostContact = true;
        libRenderStatus();
      }
      return;
    }
    lib.failures = 0;
    libRenderStatus();
    if (!lib.status.job.running) {
      clearInterval(lib.timer);
      lib.timer = null;
      libLoadCounts();
      if (lib.current) libRun(lib.current.id, 0);
    }
  }, 1500);
}

// ------------------------------------------------------------------ status and scanning

async function libScan(full) {
  if (full && !confirm('Read every file again? For a big library on a network drive this can take a long time.')) return;
  const data = await api('/api/library/scan', { full: !!full });
  lib.status = Object.assign({}, lib.status, { job: data.job });
  libRenderStatus();
  libPoll();
}

async function libStop() {
  await api('/api/library/stop', {});
  lib.status = await api('/api/library/status');
  libRenderStatus();
}

function libRenderStatus() {
  const box = $('#libstatus');
  if (!box) return;
  box.replaceChildren();
  const s = lib.status;
  if (!s) {
    box.append('Loading…');
    return;
  }
  const job = s.job || {};
  if (job.running) {
    const reading = job.phase === 'read';
    const stuck = job.idleSeconds > 90;
    libAppend(box,
      h('div', { class: 'libline' }, (job.full ? 'Reading every file: ' : 'Scanning: ') +
        (reading ? 'tags ' + libFmt(job.done) + ' of ' + libFmt(job.total) + ' new or changed files' : 'looking for music files, ' + libFmt(job.files) + ' found so far')),
      reading && job.current ? h('div', { class: 'libline hint', title: job.current }, 'Now: ' + job.current.split('/').slice(-2).join('/')) : null,
      stuck ? h('div', { class: 'libline libwarn' }, 'No progress for ' + Math.round(job.idleSeconds / 60 * 10) / 10 + ' minutes. The scan may be stuck on a slow drive or a damaged file' +
        (job.current ? ' (' + job.current.split('/').pop() + ')' : '') + '. A file that takes longer than two minutes is skipped by itself; you can also stop the scan and start it again.') : null,
      lib.lostContact ? h('div', { class: 'libline libwarn' }, 'The page lost contact with the plugin (is Volumio restarting?). It keeps trying.') : null,
      reading ? h('progress', { max: String(job.total || 1), value: String(job.done || 0) }) : null,
      h('button', { disabled: !!job.stopping, onclick: guard(libStop) }, job.stopping ? 'Stopping…' : 'Stop the scan'),
      h('span', { class: 'hint' }, ' You can keep working: the scan runs in the background with low priority.'));
    return;
  }
  const last = s.lastScan;
  const lines = [];
  if (!s.hasIndex) {
    lines.push('The library index is still empty. Scan the library once to read the tags of all music files into a database on this device. Later scans only read new and changed files.');
  } else {
    lines.push(libFmt(s.tracks) + ' tracks in ' + libFmt(s.folders) + ' folders are in the index' +
      (s.unreadable ? ' (' + libFmt(s.unreadable) + ' could not be read)' : '') + '.');
  }
  if (last) {
    const label = { finished: 'Last scan', cancelled: 'The last scan was stopped (what was read is kept)', interrupted: 'The last scan did not finish', failed: 'The last scan failed' }[last.status] || 'Last scan';
    lines.push(label + ': ' + libWhen(last.started) + (last.finished ? ', took ' + libDuration(last.started, last.finished) : '') +
      (last.read_seconds ? ' (finding the files ' + libDuration(0, last.walk_seconds || 0) + ', reading the tags ' + libDuration(0, last.read_seconds) + ', ' + (last.threads || 1) + ' at a time)' : '') +
      (last.status === 'finished' || last.status === 'cancelled' ? ', ' + libFmt(last.changed) + ' files read, ' + libFmt(last.removed) + ' removed.' : '.'));
    if (last.message) lines.push(last.message.charAt(0).toUpperCase() + last.message.slice(1) + '.');
  }
  if (job.error) lines.push('Problem: ' + job.error);
  libAppend(box,
    ...lines.map((line) => h('div', { class: 'libline' }, line)),
    h('div', { class: 'btnrow' },
      h('button', { class: 'primary', onclick: guard(() => libScan(false)) }, s.hasIndex ? 'Scan for new and changed files' : 'Scan the library'),
      s.hasIndex ? h('button', { onclick: guard(() => libScan(true)), title: 'Read the tags of every file again, also of files that did not change' }, 'Read everything again') : null,
      h('span', { class: 'hint' }, 'Changes saved in this page update the index by themselves; scan after you changed files in another way.')));
}

// ------------------------------------------------------------------ the checks

function libRenderChecks() {
  const nav = $('#libchecks');
  if (!nav) return;
  nav.replaceChildren();
  let group = null;
  lib.queries.forEach((q) => {
    if (q.group !== group) {
      group = q.group;
      nav.append(h('h3', {}, group));
    }
    const n = lib.counts[q.id];
    nav.append(h('button', {
      class: 'libcheck' + (lib.current && lib.current.id === q.id ? ' active' : ''),
      title: q.description,
      onclick: guard(() => libSelect(q.id))
    }, h('span', {}, q.title), n === undefined ? null : h('span', { class: 'count' + (n ? '' : ' zero') }, libFmt(n))));
  });
}

function libParamsFor(q) {
  if (!q.param) return {};
  if (!lib.params[q.id]) lib.params[q.id] = { [q.param.name]: q.param.options[0].value };
  return lib.params[q.id];
}

async function libSelect(id) {
  await libRun(id, 0);
}

function libUrl(id, params, limit, offset) {
  const qs = new URLSearchParams({ id, limit: String(limit), offset: String(offset) });
  Object.entries(params || {}).forEach(([k, v]) => { if (v) qs.set(k, v); });
  return '/api/library/query?' + qs.toString();
}

async function libRun(id, offset) {
  const q = lib.queries.find((x) => x.id === id);
  if (!q) return;
  const params = libParamsFor(q);
  const data = await api(libUrl(id, params, LIB_PAGE, offset || 0));
  if (offset && lib.current && lib.current.id === id) {
    lib.current.rows.push(...data.rows);
    lib.current.total = data.total;
  } else {
    lib.current = { id, title: q.title, kind: data.kind, total: data.total, rows: data.rows, params: Object.assign({}, params) };
  }
  if (!Object.keys(params).length || params[q.param.name] === q.param.options[0].value) lib.counts[id] = data.total;
  libRenderChecks();
  libRenderResults();
}

function libRenderResults() {
  const box = $('#libresults');
  if (!box) return;
  box.replaceChildren();
  const cur = lib.current;
  if (!cur) {
    box.append(h('p', { class: 'hint' }, 'Pick a check on the left. The number next to a check is how many tracks or folders it finds. ' +
      'Click a result to open its folder, or show all found tracks in the main list to edit them there.'));
    return;
  }
  const q = lib.queries.find((x) => x.id === cur.id);
  const head = h('div', { class: 'libresulthead' }, h('h3', {}, q.title), h('p', { class: 'hint' }, q.description));
  if (q.param) {
    const select = h('select', {
      title: q.param.label,
      onchange: guard(async () => {
        lib.params[q.id] = { [q.param.name]: select.value };
        await libRun(q.id, 0);
      })
    }, q.param.options.map((o) => h('option', { value: o.value, selected: o.value === cur.params[q.param.name] }, o.label)));
    head.append(h('label', { class: 'libparam' }, q.param.label + ' ', select));
  }
  const noIndex = !lib.status || !lib.status.hasIndex;
  const shown = cur.rows.length;
  head.append(h('div', { class: 'btnrow' },
    h('span', {}, noIndex ? 'The index is empty: scan the library first.' : libFmt(cur.total) + (cur.total === 1 ? ' result' : ' results')),
    cur.kind === 'tracks' ? h('button', {
      class: 'primary', disabled: !cur.total,
      title: 'Show these tracks in the main list, so you can select and edit them there',
      onclick: guard(libShowInList)
    }, 'Show these tracks in the list' + (cur.total > LIB_MAX_IN_LIST ? ' (first ' + libFmt(LIB_MAX_IN_LIST) + ')' : '')) : null,
    h('button', { onclick: guard(() => libRun(cur.id, 0)) }, 'Run again')));
  box.append(head);
  if (!cur.total) {
    if (!noIndex) box.append(h('p', { class: 'libclean' }, 'Nothing found: this check is clean.'));
    return;
  }
  box.append(cur.kind === 'tracks' ? libTrackTable(cur.rows) : (cur.kind === 'albums' ? libAlbumTable(cur.rows) : libFolderTable(cur.rows)));
  if (shown < cur.total) {
    box.append(h('div', { class: 'btnrow' }, h('button', {
      onclick: guard(() => libRun(cur.id, shown))
    }, 'Show ' + libFmt(Math.min(LIB_PAGE, cur.total - shown)) + ' more (' + libFmt(shown) + ' of ' + libFmt(cur.total) + ' shown)')));
  }
}

function libTrackTable(rows) {
  const table = h('table', { class: 'libtable' }, h('thead', {}, h('tr', {},
    ['Title', 'Artist', 'Album', 'Track', 'Folder', 'Why'].map((t) => h('th', {}, t)))));
  const body = h('tbody', {});
  rows.forEach((r) => {
    const rel = libRelative(r.folder, r.root);
    body.append(h('tr', { class: 'libresult', title: r.path, onclick: guard(() => libOpenTrack(r)) },
      h('td', { class: r.title ? '' : 'empty' }, r.title || '—'),
      h('td', { class: r.artist ? '' : 'empty' }, r.artist || '—'),
      h('td', { class: r.album ? '' : 'empty' }, r.album || '—'),
      h('td', { class: 'num' }, r.tracknumber || ''),
      h('td', { class: 'folder', title: r.folder }, rel + '/' + r.name),
      h('td', { class: 'why' }, r.reason || '')));
  });
  table.append(body);
  return h('div', { class: 'libtablewrap' }, table);
}

function libAlbumTable(rows) {
  const table = h('table', { class: 'libtable' }, h('thead', {}, h('tr', {},
    ['Folder', 'Album', 'Disc', 'Tracks', 'Why'].map((t) => h('th', {}, t)))));
  const body = h('tbody', {});
  rows.forEach((r) => {
    body.append(h('tr', { class: 'libresult', title: r.path, onclick: guard(() => libOpenFolder(r)) },
      h('td', { class: 'folder' }, libRelative(r.folder, r.root)),
      h('td', {}, r.album),
      h('td', { class: 'num' }, r.disc || ''),
      h('td', { class: 'num' }, r.declared ? libFmt(r.have) + ' of ' + libFmt(r.declared) : libFmt(r.have)),
      h('td', { class: 'why' }, r.reason || '')));
  });
  table.append(body);
  return h('div', { class: 'libtablewrap' }, table);
}

function libFolderTable(rows) {
  const table = h('table', { class: 'libtable' }, h('thead', {}, h('tr', {},
    ['Folder', 'Tracks', 'Cover in tags', 'Folder image', 'Why'].map((t) => h('th', {}, t)))));
  const body = h('tbody', {});
  rows.forEach((r) => {
    body.append(h('tr', { class: 'libresult', title: r.path, onclick: guard(() => libOpenFolder(r)) },
      h('td', { class: 'folder' }, libRelative(r.path, r.root)),
      h('td', { class: 'num' }, libFmt(r.audio_count)),
      h('td', { class: 'num' }, libFmt(r.with_cover) + ' / ' + libFmt(r.audio_count)),
      h('td', {}, r.volumio_image || (r.images.length ? '(other names)' : '—')),
      h('td', { class: 'why' }, r.reason || '')));
  });
  table.append(body);
  return h('div', { class: 'libtablewrap' }, table);
}

// ------------------------------------------------------------------ from a result to the main list

async function libOpenFolder(row) {
  libClose();
  await load(row.path);
}

async function libOpenTrack(row) {
  libClose();
  await load(row.folder);
  const track = state.tracks.find((t) => t.path === row.path);
  if (track && isSelectable(track)) {
    state.selected = new Set([track.path]);
    selectionChanged();
  }
  const entry = rowMap.get(row.path);
  if (entry && entry.tr.isConnected) entry.tr.scrollIntoView({ block: 'center' });
}

/** The folder as shown in the list: without the music folder in front (with its name when there are several). */
function libFolderLabel(r) {
  const rel = libRelative(r.folder, r.root);
  if (state.cfg.roots.length < 2) return rel;
  const rootName = r.root.split('/').filter(Boolean).pop() || r.root;
  return rel === r.root ? rootName : rootName + '/' + rel;
}

function libRowToTrack(r) {
  return {
    path: r.path, name: r.name, folder: libFolderLabel(r), editable: !!r.editable, loaded: true, error: null,
    tags: { title: r.title, artist: r.artist, album: r.album, albumartist: r.albumartist, tracknumber: r.tracknumber, discnumber: r.discnumber, date: r.date, genre: r.genre },
    info: {}
  };
}

/** Fetch every result of the current check (up to the limit) and show the tracks in the main list. */
async function libFetchAll(q) {
  const rows = [];
  let total = 0;
  while (rows.length < LIB_MAX_IN_LIST) {
    const data = await api(libUrl(q.id, q.params, Math.min(1000, LIB_MAX_IN_LIST - rows.length), rows.length));
    total = data.total;
    rows.push(...data.rows);
    if (!data.rows.length || rows.length >= total) break;
  }
  return { rows, total };
}

function libApplyView(query, rows, total, keepSelection) {
  const keep = keepSelection ? new Set(state.selected) : new Set();
  state.loadToken += 1;
  state.loading = null;
  state.virtual = { query, title: query.title, total };
  state.path = '';
  state.parent = null;
  state.dirs = [];
  state.tracks = rows.map(libRowToTrack);
  state.recursive = true;
  state.collapsed = new Set();
  state.truncated = total > rows.length;
  state.limit = rows.length;
  state.folderWritable = true;
  state.folderNote = null;
  state.canEnable = false;
  state.autoRw = true;
  state.selected = new Set(state.tracks.filter((t) => keep.has(t.path) && isSelectable(t)).map((t) => t.path));
  state.anchor = null;
  state.dirty.clear();
  state.preview = null;
  state.artVersion += 1;
  render();
  refreshRw();
}

async function libShowInList() {
  const q = lib.current;
  if (!q || q.kind !== 'tracks') return;
  const { rows, total } = await libFetchAll(q);
  libClose();
  libApplyView({ id: q.id, title: q.title, params: q.params }, rows, total, false);
}

/** After a save, a rename or an undo: run the check again, so tracks that are fixed drop out of the list. */
async function libReloadView() {
  const view = state.virtual;
  if (!view) return;
  const { rows, total } = await libFetchAll(view.query);
  libApplyView(view.query, rows, total, true);
}

function libBackToFolders() {
  return load('');
}

$('#libbtn').addEventListener('click', guard(libOpen));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && lib.open) libClose(); });
