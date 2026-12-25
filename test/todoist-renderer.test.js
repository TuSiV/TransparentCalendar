// Run the actual renderer functions in a VM with a minimal DOM and mocked IPC.
// This covers provider-specific date and account handling without Electron or credentials.
process.env.TZ = 'America/Los_Angeles';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const CalendarView = require('../src/renderer/calendar-view');

function script(name) {
  return fs.readFileSync(path.join(__dirname, '../src/renderer', name), 'utf8')
    .replace(/^init\(\)\.catch.*$/m, '');
}
function fakeDocument(nodes) {
  return {
    getElementById: id => nodes[id] ||= {
      classList: { remove() {}, toggle() {}, add() {} },
      querySelectorAll: () => [], setAttribute() {}, textContent: '', innerHTML: '', value: '',
    },
  };
}

test('Todoist date-only placement, no-due display, escaped content, stale cache recovery and account-bound actions', async () => {
  const nodes = {};
  const document = fakeDocument(nodes);
  const tasks = [
    { id: 'x', provider: 'todoist', projectId: 'p', subject: '<script>test</script>', status: 'notStarted', dueDateTime: '2027-01-03' },
    { id: 'y', provider: 'todoist', projectId: 'p', subject: 'No due', status: 'notStarted', dueDateTime: null },
  ];
  let error = '', action, request;
  const context = vm.createContext({ document, CalendarView, Date, api: {
    localEvents: async () => [], localTasks: async () => [], todoistTasks: async () => ({ tasks, error }),
    todoistToggle: async (...args) => { action = args; },
    openEntry: async arg => { request = arg; },
  } });
  const evaluate = source => vm.runInContext(source, context);
  evaluate(script('renderer.js'));
  await evaluate(`state.view = new Date(2027, 0, 1); state.selectedKey = '2027-01-03';
    state.todoEnabled = true; state.todoistProjectId = 'p';
    userSettings = {todoistAccountKey:'account', autoSync:true};
    const actualRenderGrid = renderGrid; renderGrid = () => {}; renderEvents = () => {}; loadMonth()`);
  assert.equal(evaluate(`state.tasks.get('2027-01-03').find(t => t.id === 'x').id`), 'x');
  assert.equal(evaluate(`state.tasks.get(dateKey(new Date())).find(t => t.id === 'y').dueDateTime`), null);
  evaluate('actualRenderGrid()');
  assert.match(nodes.grid.innerHTML, /data-key="2027-01-03"[^>]*>[^<]*<span class="num">3<\/span><span class="dots"><span class="task-dot">/);
  assert.match(nodes.todoList.innerHTML, /&lt;script&gt;test/);
  assert.doesNotMatch(nodes.todoList.innerHTML, /<script>/);
  await evaluate(`handleToggleTask(state.tasks.get('2027-01-03').find(t => t.id === 'x'))`);
  assert.deepEqual(action, ['p', 'x', true, 'account']);
  tasks[0].status = 'completed';
  await evaluate('loadMonth()');
  await evaluate(`handleToggleTask(state.tasks.get('2027-01-03').find(t => t.id === 'x'))`);
  assert.deepEqual(action, ['p', 'x', false, 'account']);
  tasks[0].status = 'notStarted';
  await evaluate(`openLocalDetail('task', state.tasks.get('2027-01-03').find(t => t.id === 'x'))`);
  assert.equal(request.accountKey, 'account');
  assert.equal(request.provider, 'todoist');
  error = 'offline';
  await evaluate('loadMonth(true)');
  assert.match(nodes.todoList.innerHTML, /disabled/);
  assert.match(nodes.todoList.innerHTML, /offline/);
  error = '';
  await evaluate('loadMonth(true)');
  assert.doesNotMatch(nodes.todoList.innerHTML, /disabled|offline/);
  evaluate(`state.selectedKey = dateKey(new Date()); renderTodoPanel()`);
  assert.match(nodes.todoList.innerHTML, /无截止日/);
  const today = evaluate(`state.view = new Date(); state.tasks = new Map([[dateKey(new Date()), [{...state.tasks.get(dateKey(new Date())).find(t => t.id === 'y')}]]]); actualRenderGrid(); dateKey(new Date())`);
  const todayButton = nodes.grid.innerHTML.split(`data-key="${today}"`)[1].split('</button>')[0];
  assert.doesNotMatch(todayButton, /task-dot/);
  evaluate(`state.todoistProjectId = 'different-project'`);
  await evaluate('loadMonth(true)');
  assert.doesNotMatch(nodes.todoList.innerHTML, /No due|script/);
});

test('Todoist editor preserves exact timed and recurring dates on ordinary edits', async () => {
  const nodes = {};
  const document = fakeDocument(nodes);
  let saved;
  const context = vm.createContext({ document, Date, api: { saveEntry: async values => { saved = values; } } });
  const evaluate = source => vm.runInContext(source, context);
  evaluate(script('entry.js'));
  // UTC January 3 at 02:00 is local January 2 in Los Angeles.
  document.getElementById('detailDue').value = '2027-01-02';
  document.getElementById('detailSubject').value = 'new';
  document.getElementById('detailNotes').value = 'note';
  document.getElementById('detailImportance').value = 'normal';
  document.getElementById('detailStatus').value = 'notStarted';
  await evaluate(`entry = {target:'todoist',mode:'view',kind:'task',item:{dueDateTime:'2027-01-03T02:00:00Z'}};
    editing = true; save({preventDefault(){}})`);
  assert.equal(saved.dueDateTime, '2027-01-03T02:00:00Z');
  nodes.detailDue.value = '2027-02-01';
  await evaluate(`entry.item.recurring = true; save({preventDefault(){}})`);
  assert.equal(saved.dueDateTime, '2027-01-03T02:00:00Z');
  await evaluate(`entry.item.recurring = false; save({preventDefault(){}})`);
  assert.equal(saved.dueDateTime, '2027-02-01');
  nodes.detailDue.value = '';
  await evaluate('save({preventDefault(){}})');
  assert.equal(saved.dueDateTime, null);
});
