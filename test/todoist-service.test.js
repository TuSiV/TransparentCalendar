const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTodoistService } = require('../src/todoist-service');

const project = (id, inbox = false) => ({id, name: 'Project ' + id, inbox});
const task = (id, projectId = 'inbox', extra = {}) => ({
  id, projectId, provider: 'todoist', subject: 'task ' + id, notes: '',
  dueDateTime: null, recurring: false, status: 'notStarted', ...extra,
});
function fixture(t, platform = 'linux') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todoist-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const data = {
    projects: [project('other'), project('inbox', true)],
    tasks: [task('a'), task('b', 'inbox', { dueDateTime: '2026-12-25' }), task('r', 'inbox', { recurring: true }), task('c', 'other')],
    readError: false, writes: [], reads: 0, now: 10000,
  };
  const safeStorage = {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'kwallet5',
    // Reversible fake, only for testing that the application persists ciphertext.
    encryptString: value => Buffer.from(value.split('').reverse().join('')),
    decryptString: value => value.toString().split('').reverse().join(''),
  };
  const api = {
    async getProjects(token) {
      if (token === 'bad-secret') throw Object.assign(new Error('bad-secret; leaked'), { status: 401 });
      if (data.readError) throw new Error('secret data');
      return structuredClone(data.projects);
    },
    async getTasks(_token, projectId) {
      data.reads++;
      if (data.readError) throw new Error('raw private token');
      return structuredClone(data.tasks.filter(t => t.projectId === projectId && t.status !== 'completed'));
    },
    async createTask(_token, projectId, values) {
      data.writes.push(['create', projectId]);
      const result = task('new', projectId, values);
      data.tasks.push(result);
      return structuredClone(result);
    },
    async updateTask(_token, id, values) {
      data.writes.push(['update', id]);
      const record = data.tasks.find(t => t.id === id);
      Object.assign(record, values);
      return structuredClone(record);
    },
    async completeTask(_token, id) {
      data.writes.push(['close', id]);
      const record = data.tasks.find(t => t.id === id);
      if (record.recurring) record.dueDateTime = '2026-12-26';
      else record.status = 'completed';
    },
    async reopenTask(_token, id) {
      data.writes.push(['reopen', id]);
      data.tasks.find(t => t.id === id).status = 'notStarted';
    },
  };
  const make = () => createTodoistService({api, safeStorage, platform, dir: () => dir, now: () => data.now});
  return { service: make(), make, data, safeStorage, dir, api };
}

test('encrypted credential only, validates replacement before keeping project/account cache, persists selection', async t => {
  const {service, make, dir, data} = fixture(t);
  assert.equal(service.state().todoistConnected, false);
  await service.connect('personal-secret');
  const originalState = service.state();
  assert.equal(originalState.todoistProjectId, 'inbox');
  assert.ok(originalState.todoistAccountKey);
  assert.equal((await service.projects()).projects.length, 2);
  await service.select('other');
  assert.deepEqual((await service.tasks()).tasks.map(t => t.id), ['c']);
  assert.notEqual(service.state().todoistProjectId, originalState.todoistProjectId);
  const saved = fs.readFileSync(path.join(dir,'todoist-state.json'), 'utf8');
  assert.ok(!saved.includes('personal-secret'));
  assert.ok(JSON.parse(saved).encryptedToken);
  const restarted = make();
  assert.deepEqual(restarted.state(), service.state());
  data.readError = true;
  assert.deepEqual((await restarted.tasks(true)).tasks.map(t => t.id), ['c']);
  data.readError = false;
  await assert.rejects(service.connect('bad-secret'), error => /授权失败/.test(error.message) && !error.message.includes('secret'));
  assert.equal(service.state().todoistAccountKey, originalState.todoistAccountKey);
  await service.disconnect();
  assert.equal(service.state().todoistConnected, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'todoist-state.json'), 'utf8')).caches, {});
  assert.equal(make().state().todoistConnected, false);
});

test('unsafe key storage rejected without writing credentials', async t => {
  const {service, safeStorage, dir} = fixture(t);
  safeStorage.getSelectedStorageBackend = () => 'basic_text';
  await assert.rejects(service.connect('personal-secret'), /安全存储/);
  assert.deepEqual(fs.readdirSync(dir), []);
  safeStorage.getSelectedStorageBackend = () => 'kwallet5';
  safeStorage.isEncryptionAvailable = () => false;
  await assert.rejects(service.connect('anything'), /安全存储/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('includes dated and undated tasks, shares queued cache and reports stale data on failure', async t => {
  const {service, data} = fixture(t);
  await service.connect('secret');
  assert.deepEqual(await service.tasks(false, Infinity), { tasks: [] });
  assert.equal(data.reads, 0);
  const [one,two] = await Promise.all([service.tasks(), service.tasks()]);
  assert.deepEqual(one, two);
  assert.equal(data.reads, 1);
  assert.equal(one.tasks.length, 3);
  assert.equal(one.tasks.find(t => t.id === 'a').dueDateTime, null);
  assert.equal(one.tasks.find(t => t.id === 'b').dueDateTime, '2026-12-25');
  data.readError = true;
  let result = await service.tasks(true);
  assert.deepEqual(result.tasks, one.tasks);
  assert.match(result.error, /连接或请求失败/);
  assert.doesNotMatch(result.error, /raw private token/);
  assert.deepEqual(await service.tasks(false, Infinity), result);
  assert.deepEqual(await service.tasks(), result);
  data.now += 600001;
  result = await service.tasks();
  assert.ok(result.error);
  data.readError = false;
  assert.deepEqual(await service.tasks(), one);
});

test('manual completion is remembered while active tasks refresh; reopen and recurring completion', async t => {
  const {service, data, make} = fixture(t);
  await service.connect('secret');
  await service.tasks();
  const key = service.state().todoistAccountKey;
  await service.toggle('inbox', 'a', true, key);
  let result = await service.tasks(true);
  assert.equal(result.tasks.find(t => t.id === 'a').status, 'completed');
  // Completed tasks survive restart; only locally closed (nonrecurring) tasks are retained.
  const restarted = make();
  assert.equal((await restarted.tasks(true)).tasks.find(t => t.id === 'a').status, 'completed');
  await service.toggle('inbox', 'a', false, key);
  assert.equal((await service.tasks(true)).tasks.find(t => t.id === 'a').status, 'notStarted');
  await service.toggle('inbox', 'r', true, key);
  result = await service.tasks(true);
  assert.equal(result.tasks.find(t => t.id === 'r').status, 'notStarted');
  assert.equal(result.tasks.find(t => t.id === 'r').dueDateTime, '2026-12-26');
  await assert.rejects(service.toggle('other', 'c', true, key), /项目已变化/);
  assert.deepEqual(data.writes, [['close','a'],['reopen','a'],['close','r']]);
});

test('create and edit selected project only; reject stale editor and queued writes after account switch', async t => {
  const {service, data} = fixture(t);
  await service.connect('secret');
  await service.tasks();
  const key = service.state().todoistAccountKey;
  const original = service.lookup('inbox', 'b', key);
  const created = await service.save('inbox', key, null, { subject: 'created', dueDateTime: null, notes: 'N' }, null);
  assert.equal(created.projectId, 'inbox');
  const edited = await service.save('inbox', key, 'b', { subject: 'edited', notes: '', dueDateTime: '2026-12-27' }, original);
  assert.equal(edited.subject, 'edited');
  assert.equal(service.lookup('inbox','b').dueDateTime, '2026-12-27');
  await assert.rejects(service.save('inbox', key, 'b', {subject: 'stale'}, original), /任务已变化/);
  const connecting = service.connect('other-secret');
  const queued = service.toggle('inbox', 'a', true, key);
  await connecting;
  await assert.rejects(queued, /账号已变化/);
  assert.equal(service.lookup('inbox','a',key), null);
  await assert.rejects(service.save('inbox',key,null,{subject:'wrong account'},null), /账号已变化/);
  assert.deepEqual(data.writes, [['create','inbox'],['update','b']]);
});

test('project change rejects queued operations with stale selection and does not remove remote tasks', async t => {
  const { service, data } = fixture(t);
  await service.connect('secret');
  await service.tasks();
  const select = service.select('other');
  const toggle = service.toggle('inbox','a',true);
  await select;
  await assert.rejects(toggle,/项目已变化/);
  assert.deepEqual((await service.tasks()).tasks.map(t => t.id), ['c']);
  await service.disconnect();
  assert.equal(data.tasks.length, 4);
  assert.deepEqual(data.writes, []);
});

test('Windows credential protection does not rely on Linux keyring selectors', async t => {
  const {service, safeStorage} = fixture(t, 'win32');
  safeStorage.getSelectedStorageBackend = () => { throw new Error('Linux only'); };
  await service.connect('windows-test');
  assert.equal(service.state().todoistConnected, true);
});
