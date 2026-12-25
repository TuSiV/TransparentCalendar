// Todoist API v1: https://developer.todoist.com/api/v1/
// Keep the provider token and all HTTP requests in Electron's main process.
const API = 'https://api.todoist.com/api/v1';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE_SIZE = 200;

function resourceId(id) {
  // Opaque string IDs, including older numeric IDs. No path/URL interpolation.
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('Todoist 记录 ID 无效');
  return id;
}

async function request(token, endpoint, { method = 'GET', query, body } = {}) {
  if (typeof token !== 'string' || !token.trim() || /[\r\n]/.test(token)) throw new Error('请先连接 Todoist');
  const url = new URL(API + endpoint);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // Don't forward the token to any redirect target, and don't hang forever.
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('Todoist 网络连接失败，请重试');
  }
  if (!response.ok) {
    const messages = { 401: '授权失效，请重新连接', 403: '权限不足', 404: '项目或任务不存在，请刷新', 429: '请求过于频繁，请稍后重试' };
    throw new Error(`Todoist ${messages[response.status] || '请求失败'} (${response.status})`);
  }
  if (response.status === 204) return null;
  try { return await response.json(); } catch { throw new Error('Todoist 服务返回无效数据'); }
}

async function paginated(token, endpoint, query = {}, collection = 'results') {
  const items = new Map();
  const seenCursors = new Set();
  let cursor;
  // Cursors are opaque and parameter-dependent. Return no partial result on failure.
  do {
    const page = await request(token, endpoint, { query: { ...query, limit: PAGE_SIZE, cursor } });
    if (!page || !Array.isArray(page[collection]) || !(page.next_cursor === null || typeof page.next_cursor === 'string')) throw new Error('Todoist 服务返回无效分页数据');
    for (const item of page[collection]) {
      if (!item || typeof item !== 'object') throw new Error('Todoist 服务返回无效数据');
      items.set(resourceId(item.id), item);
    }
    cursor = page.next_cursor;
    if (cursor !== null) {
      if (!cursor || seenCursors.has(cursor)) throw new Error('Todoist 服务返回重复分页游标');
      seenCursors.add(cursor);
    }
  } while (cursor !== null);
  return [...items.values()];
}

function dayKey(value) {
  if (!value) return null;
  if (DATE.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (x) => String(x).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function normalizeTask(raw, completed = false) {
  if (!raw || typeof raw.content !== 'string') throw new Error('Todoist 服务返回无效任务');
  const due = raw.due?.date || null;
  if (due !== null && (typeof due !== 'string' || !dayKey(due))) throw new Error('Todoist 服务返回无效日期');
  const priority = raw.priority;
  const id = resourceId(raw.id);
  return {
    id,
    projectId: resourceId(raw.project_id),
    provider: 'todoist',
    sourceName: 'Todoist',
    subject: raw.content,
    notes: raw.description || '',
    status: completed || raw.checked === true ? 'completed' : 'notStarted',
    importance: priority >= 3 ? 'high' : 'normal',
    priority,
    dueDateTime: due,
    recurring: raw.due?.is_recurring === true,
    completedAt: completed || raw.checked === true ? (raw.completed_at || null) : null,
    updatedAt: raw.updated_at || null,
    webLink: `https://app.todoist.com/app/task/${id}`,
  };
}

async function getProjects(token) {
  const projects = await paginated(token, '/projects');
  return projects.filter((p) => !p.is_archived && !p.is_deleted && !p.is_frozen).map((p) => ({
    id: resourceId(p.id), name: typeof p.name === 'string' ? p.name : '', inbox: p.inbox_project === true,
  }));
}

async function getTasks(token, projectId) {
  const id = resourceId(projectId);
  const tasks = await paginated(token, '/tasks', { project_id: id });
  return tasks.filter((t) => t.project_id === id && !t.is_deleted && !t.checked).map((t) => normalizeTask(t));
}

function dateInput(value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error('Todoist 日期无效');
  // The existing calendar date picker uses a synthetic end-of-day time for
  // local tasks. For Todoist this is a date-only task, not a 23:59 appointment.
  const date = value.replace(/T23:59(?::00(?:\.000)?)?$/, '');
  const stamp = new Date(date + 'T12:00:00Z');
  if (!DATE.test(date) || !Number.isFinite(stamp.getTime()) || stamp.toISOString().slice(0, 10) !== date) throw new Error('Todoist 日期无效');
  return date;
}

function priorityInput(value) {
  if (Number.isInteger(value) && value >= 1 && value <= 4) return value;
  if (['low', 'normal'].includes(value)) return 1;
  if (value === 'high') return 4;
  throw new Error('Todoist 优先级无效');
}

function writeFields(values, original = null) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Todoist 任务无效');
  const out = {};
  if (Object.hasOwn(values, 'subject') && (!original || values.subject !== original.subject)) {
    if (typeof values.subject !== 'string' || !values.subject.trim() || values.subject.length > 500) throw new Error('标题不能为空或超过长度限制');
    out.content = values.subject.trim();
  }
  if (Object.hasOwn(values, 'notes') && (!original || values.notes !== original.notes)) {
    if (typeof values.notes !== 'string' || values.notes.length > 10000) throw new Error('备注无效');
    out.description = values.notes;
  }
  if (Object.hasOwn(values, 'priority')) {
    if (!original || values.priority !== original.priority) out.priority = priorityInput(values.priority);
  } else if (Object.hasOwn(values, 'importance') && (!original || values.importance !== original.importance)) {
    out.priority = priorityInput(values.importance);
  }
  if (Object.hasOwn(values, 'dueDateTime') && (!original || values.dueDateTime !== original.dueDateTime)) {
    const value = dateInput(values.dueDateTime);
    if (!original || value !== dayKey(original.dueDateTime)) {
      if (original?.recurring) throw new Error('循环任务日期请在 Todoist 中调整，以保留重复规则');
      if (value) out.due_date = value;
      // v1 treats null as unchanged, so use the documented human-readable
      // no-date expression and specify its language explicitly.
      else if (original) Object.assign(out, { due_string: 'no date', due_lang: 'en' });
    }
  }
  return out;
}

async function createTask(token, projectId, values) {
  const body = { ...writeFields(values), project_id: resourceId(projectId) };
  if (!body.content) throw new Error('标题不能为空');
  return normalizeTask(await request(token, '/tasks', { method: 'POST', body }));
}

async function updateTask(token, taskId, values, original) {
  const id = resourceId(taskId);
  if (!original || original.id !== id || original.provider !== 'todoist' || original.status === 'completed') throw new Error('Todoist 任务已完成或记录无效，请刷新');
  const body = writeFields(values, original);
  if (!Object.keys(body).length) return original;
  return normalizeTask(await request(token, `/tasks/${id}`, { method: 'POST', body }));
}

async function completeTask(token, taskId) {
  await request(token, `/tasks/${resourceId(taskId)}/close`, { method: 'POST' });
  return { ok: true };
}
async function reopenTask(token, taskId) {
  await request(token, `/tasks/${resourceId(taskId)}/reopen`, { method: 'POST' });
  return { ok: true };
}

module.exports = { getProjects, getTasks, createTask, updateTask, completeTask, reopenTask };
