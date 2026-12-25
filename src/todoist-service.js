const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_COMPLETED = 200;
const COMPLETED_AGE = 30 * 24 * 60 * 60 * 1000;
const CACHE_PROJECT_LIMIT = 8;
const EMPTY = () => ({ version: 1, accountKey: '', encryptedToken: '', projectId: '', projects: [], caches: {} });

function safeMessage(error) {
  const status = Number(error?.status || error?.statusCode);
  const message = String(error?.message || '');
  // Never propagate exception text, which may contain request headers or user data.
  if ([401, 403].includes(status) || /\b(?:401|403)\b/.test(message)) return 'Todoist 授权失败，请检查 API Token 或重新连接';
  if (status === 404 || /\b404\b/.test(message)) return 'Todoist 项目或任务已不存在，请刷新或重新选择项目';
  if (status === 429 || /\b429\b/.test(message)) return 'Todoist 请求过于频繁，请稍后刷新';
  return 'Todoist 连接或请求失败，请检查网络后重试';
}

function createTodoistService({ api, safeStorage, dir, now = Date.now, platform = process.platform }) {
  let data;
  let queue = Promise.resolve();
  const filename = () => path.join(typeof dir === 'function' ? dir() : dir, 'todoist-state.json');

  function usableStorage() {
    try {
      if (!safeStorage.isEncryptionAvailable()) return false;
      // Backend selection is a Linux-only Electron API. Other platforms use
      // the OS keychain (macOS) / DPAPI (Windows) without this selector.
      if (platform !== 'linux') return true;
      return ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'].includes(safeStorage.getSelectedStorageBackend?.());
    } catch {
      return false;
    }
  }
  function load() {
    if (data) return data;
    try {
      const value = JSON.parse(fs.readFileSync(filename(), 'utf8'));
      if (value.version !== 1 || typeof value.accountKey !== 'string' ||
          typeof value.encryptedToken !== 'string' || !Array.isArray(value.projects) ||
          !value.caches || typeof value.caches !== 'object') return data = EMPTY();
      return data = value;
    } catch {
      return data = EMPTY();
    }
  }
  function persist(next) {
    const file = filename();
    const tmp = `${file}.${crypto.randomUUID()}.tmp`;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
      fs.renameSync(tmp, file);
      data = next;
    } catch {
      try { fs.unlinkSync(tmp); } catch {}
      throw new Error('Todoist 本地存储失败，请检查磁盘权限');
    }
  }
  function tokenOf(value = load()) {
    if (!value.accountKey || !value.encryptedToken) throw new Error('请先在设置中连接 Todoist');
    if (!usableStorage()) throw new Error('系统安全存储不可用，请启用系统密钥服务后重试');
    try {
      return safeStorage.decryptString(Buffer.from(value.encryptedToken, 'base64'));
    } catch {
      throw new Error('无法解密 Todoist 凭据，请重新连接');
    }
  }
  function run(fn) {
    const op = queue.then(fn);
    queue = op.catch(() => {});
    return op;
  }
  function assertAccount(expected = load().accountKey) {
    if (load().accountKey !== expected || !expected) throw new Error('Todoist 账号已变化，请刷新后重试');
    return load();
  }
  function assertProject(projectId, accountKey) {
    const value = assertAccount(accountKey);
    if (!projectId || value.projectId !== projectId) throw new Error('Todoist 项目已变化，请刷新后重试');
    return value;
  }
  async function call(method, ...args) {
    try {
      return await api[method](...args);
    } catch (error) {
      throw new Error(safeMessage(error));
    }
  }
  function state() {
    const value = load();
    return {
      todoistConnected: Boolean(value.accountKey && value.encryptedToken),
      todoistProjectId: value.projectId || '',
      todoistAccountKey: value.accountKey || '',
    };
  }
  function validProjects(projects) {
    if (!Array.isArray(projects)) throw new Error('Todoist 项目响应无效');
    return projects.filter(p => typeof p?.id === 'string' && p.id && typeof p.name === 'string')
      .map(p => ({ id: p.id, name: p.name, inbox: Boolean(p.inbox) }));
  }
  function cacheFor(value, projectId) {
    const cache = Object.hasOwn(value.caches, projectId) && value.caches[projectId];
    return cache || { active: [], completed: [], updated: 0 };
  }
  function cleanCompleted(entries, active = []) {
    const activeIds = new Set(active.map(t => t.id));
    return entries.filter(e => Number.isFinite(e.completedAt) && now() - e.completedAt <= COMPLETED_AGE &&
      !activeIds.has(e.task.id)).slice(-MAX_COMPLETED);
  }
  function combined(cache) {
    return [...cache.active, ...cleanCompleted(cache.completed, cache.active).map(e => e.task)];
  }
  function writeCache(value, projectId, cache) {
    const entries = [[projectId, cache], ...Object.entries(value.caches).filter(([id]) => id !== projectId)]
      .slice(0, CACHE_PROJECT_LIMIT);
    persist({ ...value, caches: Object.fromEntries(entries) });
  }
  async function refreshTasks(value) {
    const projectId = value.projectId;
    const active = await call('getTasks', tokenOf(value), projectId);
    if (!Array.isArray(active)) throw new Error('Todoist 任务响应无效');
    const verified = active.filter(t => t?.projectId === projectId && typeof t.id === 'string' && t.status !== 'completed');
    const completed = cleanCompleted(cacheFor(value, projectId).completed, verified);
    const cache = { active: verified, completed, updated: now() };
    writeCache(value, projectId, cache);
    return cache;
  }
  function syncCacheAfterMutation(value, projectId, cache) {
    // Mutations already succeeded remotely. Never report a false write failure and
    // invite duplicate creation just because a cache write or refresh failed.
    try { writeCache(value, projectId, cache); }
    catch {
      data = { ...value, caches: { ...value.caches, [projectId]: cache } };
    }
  }
  function lookup(projectId, id, accountKey = load().accountKey) {
    try {
      const value = assertProject(projectId, accountKey);
      const task = combined(cacheFor(value, projectId)).find(t => t.id === id);
      return task ? structuredClone(task) : null;
    } catch {
      return null;
    }
  }

  function connect(token) {
    return run(async () => {
      if (typeof token !== 'string' || !token.trim() || token.length > 1000 || /[\s]/.test(token.trim()))
        throw new Error('请输入有效的 Todoist API Token');
      if (!usableStorage()) throw new Error('系统安全存储不可用，请启用系统密钥服务后重试');
      const projects = validProjects(await call('getProjects', token.trim()));
      let encryptedToken;
      try {
        encryptedToken = safeStorage.encryptString(token.trim()).toString('base64');
      } catch {
        throw new Error('无法安全保存 Todoist 凭据');
      }
      const projectId = (projects.find(p => p.inbox) || projects[0])?.id || '';
      persist({ ...EMPTY(), accountKey: crypto.randomUUID(), encryptedToken, projectId, projects });
      return state();
    });
  }
  function disconnect() {
    return run(() => {
      persist(EMPTY());
      return state();
    });
  }
  function projects() {
    const accountKey = load().accountKey;
    return run(async () => {
      if (!accountKey && !load().accountKey) return { projects: [] };
      const value = assertAccount(accountKey);
      try {
        const current = validProjects(await call('getProjects', tokenOf(value)));
        persist({ ...value, projects: current });
        return { projects: current };
      } catch (error) {
        return { projects: value.projects, error: error.message };
      }
    });
  }
  function select(projectId) {
    const accountKey = load().accountKey;
    return run(async () => {
      const value = assertAccount(accountKey);
      if (typeof projectId !== 'string' || !value.projects.some(p => p.id === projectId))
        throw new Error('请选择有效的 Todoist 项目');
      persist({ ...value, projectId });
      return state();
    });
  }
  function tasks(force = false, maxAgeMs = 600000) {
    const { todoistAccountKey, todoistProjectId } = state();
    return run(async () => {
      if (!todoistAccountKey || !todoistProjectId) return { tasks: [] };
      const value = assertProject(todoistProjectId, todoistAccountKey);
      const cache = cacheFor(value, todoistProjectId);
      if (!force && (maxAgeMs === Infinity || (cache.updated && now() - cache.updated < maxAgeMs)))
        return { tasks: combined(cache), ...(cache.error ? { error: cache.error } : {}) };
      try {
        return { tasks: combined(await refreshTasks(value)) };
      } catch (error) {
        // Preserve the previous successful cache and the most recent failure status.
        const stale = { ...cache, error: error.message };
        try { writeCache(value, todoistProjectId, stale); } catch {}
        return { tasks: combined(cache), error: error.message };
      }
    });
  }
  function toggle(projectId, id, completed, accountKey = load().accountKey) {
    return run(async () => {
      const value = assertProject(projectId, accountKey);
      if (typeof completed !== 'boolean' || typeof id !== 'string') throw new Error('任务状态无效');
      const cache = cacheFor(value, projectId);
      const task = combined(cache).find(t => t.id === id);
      if (!task) throw new Error('任务不存在或已变化，请刷新后重试');
      if ((task.status === 'completed') === completed) return { ok: true };
      const token = tokenOf(value);
      if (completed) {
        await call('completeTask', token, id);
        const active = cache.active.filter(t => t.id !== id);
        const completedEntries = task.recurring ? cache.completed : [...cache.completed, {
          completedAt: now(), task: { ...task, status: 'completed' },
        }];
        syncCacheAfterMutation(value, projectId, { active, completed: cleanCompleted(completedEntries, active), updated: 0 });
      } else {
        await call('reopenTask', token, id);
        syncCacheAfterMutation(value, projectId, {
          active: [...cache.active.filter(t => t.id !== id), { ...task, status: 'notStarted' }],
          completed: cache.completed.filter(e => e.task.id !== id), updated: 0,
        });
      }
      // Renderer refreshes and surfaces the cache error if the subsequent read fails.
      return { ok: true };
    });
  }
  function save(projectId, accountKey, id, values, original) {
    return run(async () => {
      const value = assertProject(projectId, accountKey);
      const cache = cacheFor(value, projectId);
      const token = tokenOf(value);
      if (!values || typeof values.subject !== 'string' || !values.subject.trim()) throw new Error('标题不能为空');
      let saved;
      if (id) {
        const current = combined(cache).find(t => t.id === id);
        if (!current || JSON.stringify(current) !== JSON.stringify(original))
          throw new Error('Todoist 任务已变化，请关闭窗口并重新打开');
        if (current.status === 'completed') throw new Error('请先重新打开已完成任务');
        saved = await call('updateTask', token, id, values, current);
        saved ||= { ...current, subject: values.subject, notes: values.notes, dueDateTime: values.dueDateTime };
      } else {
        saved = await call('createTask', token, projectId, values);
      }
      if (saved && typeof saved.id === 'string' && saved.projectId === projectId) {
        const active = [...cache.active.filter(t => t.id !== saved.id), saved];
        syncCacheAfterMutation(value, projectId, { active, completed: cleanCompleted(cache.completed, active), updated: 0 });
      } else {
        syncCacheAfterMutation(value, projectId, { ...cache, updated: 0 });
      }
      return saved;
    });
  }
  return { state, connect, disconnect, projects, select, tasks, toggle, save, lookup };
}

module.exports = { createTodoistService };
