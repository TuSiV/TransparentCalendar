const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');

// Run the production Electron main process, task service, API client, entry
// session handling and preload bridge, with only the external boundaries
// (native windows/keychain, Microsoft identity and HTTP) replaced.
const sourceDir = path.resolve(__dirname, '../src');
const tokenA = 'synthetic-test-token-a';
const tokenB = 'synthetic-test-token-b';
const clientId = '12345678-1234-1234-1234-123456789abc';
const credentials = { homeAccountId: 'outlook-user', username: 'fixture@example.test' };
const graphSource = { id: 'graph', type: 'graph', accountId: credentials.homeAccountId, calendarId: 'calendar', name: 'Outlook', color: '#60a5fa', visible: true, sync: true };
const icsSource = { id: 'ics', type: 'ics', url: 'https://calendar.example.test/feed.ics', name: 'ICS', color: '#34d399', visible: true, sync: true };
const projects = [{ id: 'inbox', name: 'Inbox', inbox_project: true }, { id: 'work', name: 'Work', inbox_project: false }];
const localValues = (subject, dueDateTime = null, notes = '') => ({ subject, notes, dueDateTime, importance: 'normal', status: 'notStarted' });
const turn = () => new Promise(resolve => setImmediate(resolve));
function remoteTask(id, content, date, project_id = 'work') {
  return { id, project_id, content, description: '', priority: 1, checked: false, due: date ? { date, is_recurring: false } : null };
}

async function loadFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'calendar-todoist-ipc-'));
  const windows = [], messages = [], calls = [], scopes = [], handlers = new Map();
  const ipcMain = new EventEmitter();
  ipcMain.handle = (name, fn) => {
    assert.ok(!handlers.has(name), 'duplicate IPC handler ' + name);
    handlers.set(name, fn);
  };
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super();
      this.bounds = { x: 0, y: 0, width: 500, height: 600, ...options };
      this.destroyed = false;
      this.webContents = Object.assign(new EventEmitter(), {
        id: windows.length + 1, mainFrame: {},
        isDestroyed: () => this.destroyed,
        send: (channel, value) => {
          messages.push({ channel, value: structuredClone(value) });
          this.webContents.emit(channel, {}, structuredClone(value));
        },
      });
      windows.push(this);
    }
    setAlwaysOnTop() {}
    setIgnoreMouseEvents() {}
    setMinimumSize() {}
    setBounds(bounds) { this.bounds = bounds; }
    getBounds() { return this.bounds; }
    isDestroyed() { return this.destroyed; }
    isMinimized() { return false; }
    show() {}
    focus() {}
    loadFile(filename) { this.page = path.basename(filename); this.emit('ready-to-show'); }
    close() {
      let interrupted = false;
      this.emit('close', { preventDefault() { interrupted = true; } });
      if (!interrupted) {
        this.destroyed = true;
        this.emit('closed');
      }
    }
  }
  const app = new EventEmitter();
  Object.assign(app, {
    getPath: () => dir, getVersion: () => 'test', getAppPath: () => sourceDir,
    isPackaged: false, requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(), quit() {}, getLoginItemSettings: () => ({ openAtLogin: false }),
  });
  const area = { workArea: { x: 0, y: 0, width: 1200, height: 900 } };
  // Model encrypted-at-rest storage without actual operating-system credentials.
  // This rejects plaintext assumptions and verifies that the decrypted token is
  // used for network calls. The encryption backend itself is an Electron concern.
  const secrets = new Map();
  const electron = {
    app, BrowserWindow: FakeWindow, ipcMain,
    nativeImage: { createFromPath: () => ({}) },
    Tray: class extends EventEmitter { setToolTip() {} setContextMenu() {} },
    Menu: { buildFromTemplate: x => x },
    globalShortcut: { unregisterAll() {}, register: () => true },
    screen: { getPrimaryDisplay: () => area, getDisplayMatching: () => area, getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
    dialog: { showMessageBox: async () => ({ response: 1 }) },
    shell: { openExternal: async () => {} },
    safeStorage: {
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => 'gnome_libsecret',
      encryptString(value) {
        const bytes = Buffer.from('opaque-fixture-secret-' + (secrets.size + 1));
        secrets.set(bytes.toString('base64'), value);
        return bytes;
      },
      decryptString(bytes) {
        const value = secrets.get(bytes.toString('base64'));
        if (!value) throw new Error('missing fixture secret');
        return value;
      },
    },
  };
  class FakeMicrosoftClient {
    getTokenCache() { return { getAllAccounts: async () => [credentials] }; }
    async acquireTokenSilent(options) { scopes.push(options.scopes); return { accessToken: 'fixture-graph-token' }; }
    async acquireTokenByDeviceCode(options) { scopes.push(options.scopes); return { account: credentials }; }
  }

  const rawTasks = new Map([
    [tokenA, new Map([['first', remoteTask('first', 'Dated', '2026-12-25')], ['undated', remoteTask('undated', 'No due date', null)], ['timed', remoteTask('timed', 'Timed', '2026-12-26T10:00:00Z')]])],
    [tokenB, new Map([['first', remoteTask('first', 'Other account task', null)]])],
  ]);
  let nextId = 0, networkStatus = 200;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const page = results => json({ results, next_cursor: null });
  const originalFetch = global.fetch;
  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    const method = options.method || 'GET';
    const authorization = options.headers?.Authorization;
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url: url.href, method, authorization, body });
    if (url.host === 'api.todoist.com') {
      const token = authorization?.replace(/^Bearer /, '');
      const account = rawTasks.get(token);
      if (!account) return json({ error: 'unknown token' }, 401);
      if (networkStatus !== 200) return json({ error: 'provider echoed ' + token }, networkStatus);
      assert.equal(options.redirect, 'error');
      const route = url.pathname.replace(/^\/api\/v1/, '');
      if (route === '/projects' && method === 'GET') return page(projects);
      if (route === '/tasks' && method === 'GET') return page([...account.values()].filter(item => item.project_id === url.searchParams.get('project_id') && !item.checked));
      if (route === '/tasks' && method === 'POST') {
        const task = remoteTask('created-' + ++nextId, body.content, body.due_date || null, body.project_id);
        task.description = body.description || '';
        account.set(task.id, task);
        return json(task, 200);
      }
      const [, id, action] = route.match(/^\/tasks\/([^/]+)(?:\/(close|reopen))?$/) || [];
      assert.ok(id && account.has(id), 'unknown task endpoint: ' + route);
      const task = account.get(id);
      assert.equal(method, 'POST');
      if (action) {
        task.checked = action === 'close';
        return new Response(null, { status: 204 });
      }
      if ('content' in body) task.content = body.content;
      if ('description' in body) task.description = body.description;
      if (body.due_string === 'no date') task.due = null;
      if ('due_date' in body) task.due = { date: body.due_date, is_recurring: false };
      if ('priority' in body) task.priority = body.priority;
      return json(task);
    }
    if (url.host === 'graph.microsoft.com') {
      assert.equal(authorization, 'Bearer fixture-graph-token');
      assert.ok(!url.pathname.includes('/todo/'), 'legacy Graph task request');
      return json({ value: [{ id: 'event', subject: 'Outlook meeting', start: { dateTime: '2026-12-25T09:00:00' }, end: { dateTime: '2026-12-25T10:00:00' } }] });
    }
    if (url.host === 'calendar.example.test') return new Response('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:fixture\r\nDTSTAMP:20261225T000000Z\r\nDTSTART:20261225T100000Z\r\nDTEND:20261225T110000Z\r\nSUMMARY:ICS meeting\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n');
    throw new Error('Unexpected network endpoint: ' + url.host);
  };

  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ clientId, defaultTaskTarget: 'outlook', todoEnabled: true, todoListId: 'old-list', sources: [graphSource, icsSource] }));
  fs.writeFileSync(path.join(dir, 'local-tasks.json'), JSON.stringify([{ id: 'legacy', ...localValues('Legacy local'), local: true }]));
  const originalLoad = Module._load;
  Module._load = function(name, ...args) {
    if (name === 'electron') return electron;
    if (name === '@azure/msal-node') return { PublicClientApplication: FakeMicrosoftClient };
    return originalLoad.call(this, name, ...args);
  };
  t.after(() => {
    Module._load = originalLoad;
    global.fetch = originalFetch;
    for (const key of Object.keys(require.cache)) if (key.startsWith(sourceDir + path.sep)) delete require.cache[key];
    fs.rmSync(dir, { recursive: true, force: true });
  });

  require(path.join(sourceDir, 'main.js'));
  await turn();
  function bridge(window, senderFrame = window.webContents.mainFrame) {
    const event = { sender: window.webContents, senderFrame };
    const renderer = {
      invoke: async (name, ...args) => {
        assert.ok(handlers.has(name), 'missing IPC handler ' + name);
        return structuredClone(await handlers.get(name)(event, ...structuredClone(args)));
      },
      on(name, listener) { window.webContents.on(name, listener); },
      send(name, ...args) { ipcMain.emit(name, event, ...args); },
    };
    let api;
    vm.runInNewContext(fs.readFileSync(path.join(sourceDir, 'preload.js'), 'utf8'), {
      require: name => {
        assert.equal(name, 'electron');
        return { ipcRenderer: renderer, contextBridge: { exposeInMainWorld(name, value) { assert.equal(name, 'api'); api = value; } } };
      },
    }, { filename: 'preload.js' });
    return api;
  }
  const mainWindow = windows.find(w => w.page === 'index.html');
  const main = bridge(mainWindow);
  await main.openSettings();
  const settingsWindow = windows.find(w => w.page === 'settings.html');
  const settings = bridge(settingsWindow);
  async function editor(request) {
    const before = windows.length;
    await main.openEntry(request);
    assert.equal(windows.length, before + 1);
    assert.equal(windows.at(-1).page, 'entry.html');
    return bridge(windows.at(-1));
  }
  return { dir, main, settings, calls, scopes, messages, rawTasks, editor, settingsFrame: bridge(settingsWindow, {}), failNetwork: value => { networkStatus = value; } };
}

test('Todoist migration and lifecycle through production preload, IPC and entry windows', async t => {
  const { dir, main, settings, calls, scopes, messages, rawTasks, editor, settingsFrame, failNetwork } = await loadFixture(t);
  let prefs = await main.getSettings();
  assert.equal(prefs.defaultTaskTarget, 'local');
  assert.equal(prefs.todoistConnected, false);
  assert.ok(!('todoEnabled' in prefs) && !('todoListId' in prefs));
  assert.equal(typeof main.todoLists, 'undefined');
  assert.equal((await main.listAccounts())[0].id, credentials.homeAccountId);
  await settings.login();
  const calendars = await main.getEvents('2026-12-24T00:00:00Z', '2026-12-27T00:00:00Z', true);
  assert.deepEqual(calendars.events.map(x => x.subject).sort(), ['ICS meeting', 'Outlook meeting']);
  assert.ok(scopes.length >= 2 && scopes.every(list => list.includes('Calendars.Read') && !list.includes('Tasks.ReadWrite')));
  assert.equal((await main.localTasks())[0].subject, 'Legacy local');

  let edit = await editor({ kind: 'task', mode: 'create', date: '2026-12-25' });
  assert.equal((await edit.getEntry()).target, 'local');
  const local = await edit.saveEntry(localValues('Local new', null, 'local notes'));
  await turn();
  await main.localTaskComplete(local.id);
  assert.equal((await main.localTasks()).find(x => x.id === local.id).status, 'completed');
  await main.localTaskUpdate(local.id, { status: 'notStarted' });
  await main.localTaskDelete(local.id);
  assert.equal((await main.localTasks()).length, 1);

  await assert.rejects(main.todoistConnect(tokenA));
  await assert.rejects(settingsFrame.todoistConnect(tokenA));
  await assert.rejects(settings.saveSettings({ defaultTaskTarget: 'todoist' }));
  const connected = await settings.todoistConnect(tokenA);
  assert.equal(connected.todoistConnected, true);
  assert.equal(connected.todoistProjectId, 'inbox');
  assert.ok(connected.todoistAccountKey);
  assert.deepEqual((await settings.todoistProjects()).projects.map(x => x.id), ['inbox', 'work']);
  await assert.rejects(main.todoistProjects());
  assert.deepEqual((await settings.todoistTasks(true)).tasks, []);
  await assert.rejects(settings.todoistSelect('not-a-project'));
  await settings.todoistSelect('work');
  prefs = await settings.saveSettings({ defaultTaskTarget: 'todoist' });
  const accountKey = prefs.todoistAccountKey;
  assert.equal(prefs.todoistProjectId, 'work');
  assert.equal((await main.getSettings()).todoistProjectId, 'work');
  const tokenFile = fs.readFileSync(path.join(dir, 'todoist-state.json'), 'utf8');
  assert.ok(JSON.parse(tokenFile).encryptedToken);
  assert.ok(!tokenFile.includes(tokenA));
  assert.ok(!JSON.stringify(connected).includes(tokenA) && !JSON.stringify(prefs).includes(tokenA));
  assert.ok(!JSON.stringify(messages).includes(tokenA));
  assert.ok(!fs.readFileSync(path.join(dir, 'settings.json'), 'utf8').includes(tokenA));

  let { tasks } = await main.todoistTasks(true);
  assert.equal(tasks.find(x => x.id === 'first').dueDateTime, '2026-12-25');
  assert.equal(tasks.find(x => x.id === 'undated').dueDateTime, null);
  assert.equal(tasks.find(x => x.id === 'timed').dueDateTime, '2026-12-26T10:00:00Z');
  failNetwork(401);
  const offline = await main.todoistTasks(true);
  assert.equal(offline.tasks.length, 3);
  assert.ok(offline.error && !JSON.stringify(offline).includes(tokenA));
  failNetwork(200);

  edit = await editor({ kind: 'task', mode: 'create', date: '2026-12-25' });
  assert.equal((await edit.getEntry()).target, 'todoist');
  await assert.rejects(edit.todoistTasks(true));
  const created = await edit.saveEntry(localValues('Create remotely', '2026-12-25', 'details'));
  await turn();
  assert.deepEqual(calls.find(x => x.method === 'POST' && x.body?.content === 'Create remotely').body, { content: 'Create remotely', description: 'details', priority: 1, due_date: '2026-12-25', project_id: 'work' });
  assert.equal(created.projectId, 'work');
  const request = id => ({ kind: 'task', mode: 'view', provider: 'todoist', id, projectId: 'work', accountKey });
  edit = await editor(request(created.id));
  assert.equal((await edit.getEntry()).item.subject, 'Create remotely');
  await edit.saveEntry(localValues('Edited remotely', null, 'updated notes'));
  await turn();
  assert.equal(rawTasks.get(tokenA).get(created.id).due, null);
  assert.equal(rawTasks.get(tokenA).get(created.id).description, 'updated notes');
  edit = await editor(request('timed'));
  await edit.saveEntry(localValues('Timed renamed', '2026-12-26'));
  await turn();
  assert.equal(rawTasks.get(tokenA).get('timed').due.date, '2026-12-26T10:00:00Z');

  await main.todoistToggle('work', created.id, true, accountKey);
  ({ tasks } = await main.todoistTasks(true));
  assert.equal(tasks.find(x => x.id === created.id).status, 'completed');
  edit = await editor(request(created.id));
  assert.equal((await edit.getEntry()).readonly, true);
  await assert.rejects(edit.saveEntry(localValues('Not permitted')));
  await edit.closeEntry();
  await main.todoistToggle('work', created.id, false, accountKey);
  ({ tasks } = await main.todoistTasks(true));
  assert.equal(tasks.find(x => x.id === created.id).status, 'notStarted');

  // An editor opened in an old selection or an old connection (even if the
  // new account reuses the same project/task ID) cannot write into the new one.
  edit = await editor(request('first'));
  await settings.todoistSelect('inbox');
  await assert.rejects(edit.saveEntry(localValues('Wrong project')));
  await edit.closeEntry();
  await settings.todoistSelect('work');
  edit = await editor(request('first'));
  const fresh = await settings.todoistConnect(tokenB);
  assert.notEqual(fresh.todoistAccountKey, accountKey);
  await settings.todoistSelect('work');
  await main.todoistTasks(true);
  await assert.rejects(edit.saveEntry(localValues('Wrong account')));
  await assert.rejects(main.todoistToggle('work', 'first', true, accountKey));
  assert.equal(rawTasks.get(tokenB).get('first').content, 'Other account task');
  assert.equal(rawTasks.get(tokenB).get('first').checked, false);
  await edit.closeEntry();
  await settings.todoistDisconnect();
  assert.equal((await main.getSettings()).defaultTaskTarget, 'local');
  assert.equal((await main.getSettings()).todoistConnected, false);
  assert.deepEqual((await main.todoistTasks(true)).tasks, []);
  assert.equal((await main.localTasks())[0].subject, 'Legacy local');
  assert.equal((await main.listSources()).length, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'todoist-state.json'), 'utf8')).encryptedToken, '');
  assert.ok(calls.every(x => x.method !== 'DELETE' && !x.url.includes('graph.microsoft.com/v1.0/me/todo')));
  assert.ok(messages.some(x => x.channel === 'entry:changed' && x.value.item.subject === 'Edited remotely'));
});
