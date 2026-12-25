const test = require('node:test');
const assert = require('node:assert/strict');
const todo = require('../src/todo');

const token = 'test-secret-not-real';
const project = '6XExample';
const raw = (patch = {}) => ({
  id: 'task1', project_id: project, content: 'Morning report', description: 'Original notes',
  checked: false, priority: 3, due: { date: '2026-12-25', is_recurring: false }, ...patch,
});
const response = (json, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => json });

function mock(t, replies) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push({ url, opts, body: opts.body && JSON.parse(opts.body) });
    assert.equal(url.origin, 'https://api.todoist.com');
    assert.match(url.pathname, /^\/api\/v1\//);
    assert.equal(opts.headers.Authorization, `Bearer ${token}`);
    assert.equal(opts.redirect, 'error');
    const next = replies.shift();
    assert(next, 'unexpected request');
    if (next instanceof Error) throw next;
    return next;
  });
  return calls;
}

test('Todoist v1 project pagination retains opaque IDs and inbox; dedupes and filters inactive projects', async (t) => {
  const cursor = 'opaque?/+==';
  const calls = mock(t, [
    response({ results: [{ id: 'abc', name: 'Inbox', inbox_project: true }, { id: 'old', name: 'Archived', is_archived: true }], next_cursor: cursor }),
    response({ results: [{ id: 'abc', name: 'Inbox', inbox_project: true }, { id: '987', name: 'Work' }], next_cursor: null }),
  ]);
  assert.deepEqual(await todo.getProjects(token), [{ id: 'abc', name: 'Inbox', inbox: true }, { id: '987', name: 'Work', inbox: false }]);
  assert.equal(calls[0].url.pathname, '/api/v1/projects');
  assert.equal(calls[0].url.searchParams.get('limit'), '200');
  assert.equal(calls[1].url.searchParams.get('cursor'), cursor);
});

test('Todoist project tasks include no-date, floating time, fixed time; no completed or foreign-project records', async (t) => {
  const calls = mock(t, [
    response({ results: [raw(), raw({ id: 'undated', due: null })], next_cursor: 'next' }),
    response({ results: [raw({ id: 'fixed', due: { date: '2026-12-25T22:00:00Z' } }), raw({ id: 'float', due: { date: '2026-12-25T03:00:00.000000', is_recurring: true } }), raw({ id: 'archived', checked: true }), raw({ id: 'foreign', project_id: 'other' })], next_cursor: null }),
  ]);
  const tasks = await todo.getTasks(token, project);
  assert.deepEqual(tasks.map(t => [t.id, t.dueDateTime, t.recurring]), [
    ['task1', '2026-12-25', false], ['undated', null, false], ['fixed', '2026-12-25T22:00:00Z', false], ['float', '2026-12-25T03:00:00.000000', true],
  ]);
  assert.equal(tasks[0].subject, 'Morning report');
  assert.equal(tasks[0].notes, 'Original notes');
  assert.equal(tasks[0].importance, 'high');
  assert.equal(tasks[0].priority, 3);
  assert.equal(tasks[0].provider, 'todoist');
  assert(calls.every(c => c.url.searchParams.get('project_id') === project));
});

test('Todoist task creation uses selected project, date-only value and optional undated tasks', async (t) => {
  const calls = mock(t, [response(raw()), response(raw({ id: 'noDue', due: null }))]);
  const first = await todo.createTask(token, project, { subject: '  New task ', notes: 'Note', dueDateTime: '2026-12-25T23:59:00', importance: 'high' });
  assert.equal(first.id, 'task1');
  await todo.createTask(token, project, { subject: 'Without date', dueDateTime: null });
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].url.pathname, '/api/v1/tasks');
  assert.deepEqual(calls[0].body, { content: 'New task', description: 'Note', due_date: '2026-12-25', priority: 4, project_id: project });
  assert.deepEqual(calls[1].body, { content: 'Without date', project_id: project });
});

test('Todoist editing unrelated fields does not rewrite recurring timed date or exact priority', async (t) => {
  const recurring = raw({ due: { date: '2026-12-25T12:30:00', is_recurring: true } });
  const calls = mock(t, [response({ results: [recurring], next_cursor: null }), response({ ...recurring, content: 'Revised' })]);
  const [original] = await todo.getTasks(token, project);
  const updated = await todo.updateTask(token, original.id, { subject: 'Revised', notes: original.notes, importance: original.importance, dueDateTime: '2026-12-25' }, original);
  assert.equal(updated.recurring, true);
  assert.equal(updated.dueDateTime, original.dueDateTime);
  assert.equal(updated.priority, 3);
  assert.equal(calls[1].url.pathname, '/api/v1/tasks/task1');
  assert.equal(calls[1].opts.method, 'POST');
  assert.deepEqual(calls[1].body, { content: 'Revised' });
  await assert.rejects(todo.updateTask(token, original.id, { dueDateTime: '2026-12-26' }, original), /循环任务日期/);
  assert.equal(await todo.updateTask(token, original.id, { dueDateTime: original.dueDateTime }, original), original);
  assert.equal(calls.length, 2);
});

test('Todoist update uses documented date clearing and no-op behavior without null date payload', async (t) => {
  const calls = mock(t, [response({ results: [raw()], next_cursor: null }), response(raw({ due: null, description: '' }))]);
  const [original] = await todo.getTasks(token, project);
  assert.equal(await todo.updateTask(token, original.id, { subject: original.subject, dueDateTime: '2026-12-25' }, original), original);
  const updated = await todo.updateTask(token, original.id, { dueDateTime: null, notes: '' }, original);
  assert.equal(updated.dueDateTime, null);
  assert.deepEqual(calls[1].body, { description: '', due_string: 'no date', due_lang: 'en' });
});

test('Todoist completion/reopen uses close/reopen endpoints and handles successful empty 204 bodies', async (t) => {
  const calls = mock(t, [response(null, 204), response(null, 204)]);
  assert.deepEqual(await todo.completeTask(token, 'task1'), { ok: true });
  assert.deepEqual(await todo.reopenTask(token, 'task1'), { ok: true });
  assert.deepEqual(calls.map(c => [c.opts.method, c.url.pathname]), [['POST', '/api/v1/tasks/task1/close'], ['POST', '/api/v1/tasks/task1/reopen']]);
});

test('Todoist rejects path injection, invalid dates, repeated cursor, unsafe errors and partial results', async (t) => {
  const calls = mock(t, [
    response({ results: [raw()], next_cursor: 'again' }), response({ results: [], next_cursor: 'again' }),
    response({ message: token }, 401), new Error(token),
    response({ results: [raw()], next_cursor: 'again' }), response({ message: token }, 429),
  ]);
  await assert.rejects(todo.getTasks(token, '../../other'), /ID 无效/);
  await assert.rejects(todo.createTask(token, project, { subject: 'Bad date', dueDateTime: '2026-02-31' }), /日期无效/);
  assert.equal(calls.length, 0);
  await assert.rejects(todo.getTasks(token, project), /重复分页/);
  await assert.rejects(todo.getProjects(token), e => e.message.includes('401') && !e.message.includes(token));
  await assert.rejects(todo.getProjects(token), e => e.message.includes('网络连接失败') && !e.message.includes(token));
  await assert.rejects(todo.getTasks(token, project), e => e.message.includes('429') && !e.message.includes(token));
});
