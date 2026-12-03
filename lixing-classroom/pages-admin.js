'use strict';

(() => {
  const mode = document.documentElement.dataset.pagesAdmin;
  if (!['login', 'content', 'layout'].includes(mode)) return;

  const fetchNetwork = window.fetch.bind(window);
  const script = document.currentScript;
  const base = new URL('.', script.src);
  const config = {
    repository: 'DING0180/math-feedback-studio',
    branch: 'main',
    dataDirectory: 'lixing-classroom/data',
    ...window.ClassroomPagesConfig,
  };
  const namespace = new URL('https://api.github.com/');
  const sessionKey = `classroom:pages-editor:${config.repository}:${base.pathname}`;
  const sessionRoutes = new Set(['/api/manage/session', '/api/manage/logout']);
  const jsonRoutes = new Map([['/api/classroom', 'classroom.json'], ['/api/layout', 'layout.json']]);
  const snapshots = new Map();
  const routes = {
    login: new URL('manage/', base).href,
    content: new URL('manage/content.html', base).href,
    layout: new URL('manage/layout/', base).href,
  };
  let pendingSave = Promise.resolve();

  function response(body, status = 200, headers = {}) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
    });
  }

  function error(message, status) {
    return Object.assign(new Error(message), { status });
  }

  function session() {
    try {
      const value = JSON.parse(sessionStorage.getItem(sessionKey));
      return value?.username && value?.token ? value : null;
    } catch {
      return null;
    }
  }

  function clearSession() {
    sessionStorage.removeItem(sessionKey);
    snapshots.clear();
  }

  function repositoryPath() {
    const path = config.repository;
    if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(path || '')) {
      throw error('此页面尚未配置可发布的 GitHub 仓库。', 503);
    }
    return 'repos/' + path.split('/').map(encodeURIComponent).join('/');
  }

  function fileUrl(name, reading = false) {
    const data = String(config.dataDirectory || 'data').split('/').filter(Boolean);
    const url = new URL(repositoryPath() + '/contents/' + [...data, name].map(encodeURIComponent).join('/'), namespace);
    if (reading) url.searchParams.set('ref', config.branch);
    return url;
  }

  async function github(path, token, options = {}) {
    const url = new URL(path, namespace);
    if (url.origin !== namespace.origin) throw error('GitHub 接口地址无效。', 500);
    return fetchNetwork(url.href, {
      ...options,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...options.headers,
      },
    });
  }

  function githubFailure(status, action) {
    if (status === 401) return error('GitHub 访问令牌无效或已过期。请重新登录。', 401);
    if (status === 403) return error('GitHub 暂时拒绝' + action + '。请检查仓库访问和 Contents 权限后重试。', 403);
    if (status === 404) return error('找不到仓库、分支或数据文件，请检查令牌的仓库范围。', 404);
    return error('GitHub 暂时无法' + action + '，请稍后重试。', 502);
  }

  async function signIn(rawToken) {
    const token = String(rawToken || '').trim();
    if (!token || /\s/.test(token)) throw error('请填写有效的 GitHub 访问令牌。', 400);
    const path = repositoryPath();
    const [account, repository] = await Promise.all([
      github('user', token),
      github(path, token),
    ]);
    if (!account.ok) throw githubFailure(account.status, '验证登录');
    if (!repository.ok) throw githubFailure(repository.status, '读取仓库');
    const [identity, details] = await Promise.all([account.json(), repository.json()]);
    if (typeof identity.login !== 'string' || !identity.login) throw error('无法确认 GitHub 账号。', 502);
    if (details.permissions?.push === false) throw error('该 GitHub 账号没有仓库写入权限。', 403);
    await Promise.all([...jsonRoutes.values()].map(name => readRecord(name, token)));
    try {
      sessionStorage.setItem(sessionKey, JSON.stringify({ username: identity.login, token }));
    } catch {
      throw error('浏览器无法在此标签页保留登录，请允许会话存储后重试。', 503);
    }
    return { username: identity.login };
  }

  function decodeContent(content) {
    return new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, '')), letter => letter.charCodeAt(0)));
  }

  function encodeContent(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value, null, 2) + '\n');
    let binary = '';
    for (let start = 0; start < bytes.length; start += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
    }
    return btoa(binary);
  }

  async function readRecord(name, token) {
    const result = await github(fileUrl(name, true), token);
    if (!result.ok) throw githubFailure(result.status, '读取内容');
    const file = await result.json();
    if (file.encoding !== 'base64' || typeof file.content !== 'string' || typeof file.sha !== 'string') {
      throw error('仓库中的数据文件格式无效或过大。', 502);
    }
    try {
      return { sha: file.sha, data: JSON.parse(decodeContent(file.content)) };
    } catch {
      throw error('仓库中的数据文件不是有效的 JSON。', 502);
    }
  }

  function classroomValue(data, existing) {
    if (!data || !data.weekly || !data.days || typeof data.weekly !== 'object' || typeof data.days !== 'object') {
      throw error('班务资料格式不正确，请重新载入后再保存。', 400);
    }
    return { ...data, dutyRosters: data.dutyRosters ?? existing.dutyRosters ?? {} };
  }

  function version(record) {
    return { ETag: `"${record.sha}"` };
  }

  function conflict(name, record) {
    if (name === 'layout.json') {
      snapshots.set(name, record.sha);
      return response(record.data, 409, version(record));
    }
    return response({ error: '这段时间有人发布了新内容。请重新载入后核对草稿。' }, 412);
  }

  async function commit(name, data, sha, token) {
    return github(fileUrl(name), token, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: name === 'layout.json' ? '更新砺行班主页排版' : '更新砺行班班务内容',
        content: encodeContent(data),
        branch: config.branch,
        sha,
      }),
    });
  }

  async function publish(name, request, token) {
    let submitted;
    try { submitted = await request.json(); }
    catch { throw error('提交的资料不是有效的 JSON。', 400); }
    const latest = await readRecord(name, token);
    let value;
    if (name === 'layout.json') {
      if (!Number.isSafeInteger(submitted?.revision) || submitted.revision < 0) throw error('排版版本无效。', 400);
      if (submitted.revision !== latest.data.revision || snapshots.get(name) !== latest.sha) {
        return conflict(name, latest);
      }
      const { validateLayout } = await import(new URL('layout-config.mjs', base).href);
      try {
        value = { revision: latest.data.revision + 1, layout: validateLayout(submitted.layout) };
      } catch (validationError) {
        throw error(validationError.message, 400);
      }
    } else {
      const ifMatch = request.headers.get('If-Match');
      if (!ifMatch) throw error('请重新载入班务数据后发布。', 428);
      if (ifMatch !== version(latest).ETag) return conflict(name, latest);
      value = classroomValue(submitted, latest.data);
    }

    let result = await commit(name, value, latest.sha, token);
    if (result.status === 409 || result.status === 422) {
      const current = await readRecord(name, token);
      if (current.sha !== latest.sha) return conflict(name, current);
      if (result.status === 409) result = await commit(name, value, latest.sha, token);
      if (result.status === 409 || result.status === 422) {
        const after = await readRecord(name, token);
        if (after.sha !== latest.sha) return conflict(name, after);
      }
    }
    if (!result.ok) throw githubFailure(result.status, '提交发布');
    const completed = await result.json();
    const sha = completed.content?.sha;
    if (typeof sha !== 'string') throw error('GitHub 已接受提交，请重新载入以确认发布结果。', 502);
    snapshots.set(name, sha);
    return response(value, 200, version({ sha }));
  }

  function relativeRoute(pathname) {
    return pathname.startsWith(base.pathname) ? '/' + pathname.slice(base.pathname.length) : pathname;
  }

  function loginURL(next = mode) {
    const target = new URL(routes.login);
    if (next === 'layout') target.searchParams.set('next', 'layout');
    return target.href;
  }

  window.ClassroomPagesAdmin = Object.freeze({
    repository: config.repository,
    loginURL,
    destination: next => next === 'layout' ? routes.layout : routes.content,
    signedIn: () => Boolean(session()),
    signIn,
  });

  if (mode === 'login') return;

  if (!session()) location.replace(loginURL());
  window.fetch = async (input, init) => {
    const source = input instanceof Request ? input.url : input;
    const url = new URL(source, location.href);
    const path = relativeRoute(url.pathname);
    if (url.origin !== location.origin || (!sessionRoutes.has(path) && !jsonRoutes.has(path))) {
      return fetchNetwork(input, init);
    }

    const request = new Request(input instanceof Request ? input : url.href, init);
    const active = session();
    if (path === '/api/manage/logout' && request.method === 'POST') {
      clearSession();
      return response({ signedOut: true });
    }
    if (!active) return response({ error: '请先登录教师后台。' }, 401);
    if (path === '/api/manage/session' && request.method === 'GET') return response({ username: active.username });
    const name = jsonRoutes.get(path);
    if (!name) return response({ error: '请求方法不受支持。' }, 405);
    try {
      if (request.method === 'GET') {
        const record = await readRecord(name, active.token);
        snapshots.set(name, record.sha);
        const data = name === 'classroom.json' ? { ...record.data, dutyRosters: record.data.dutyRosters ?? {} } : record.data;
        return response(data, 200, version(record));
      }
      if (request.method === 'PUT') {
        const task = pendingSave.then(() => publish(name, request, active.token));
        pendingSave = task.catch(() => {});
        return await task;
      }
      return response({ error: '请求方法不受支持。' }, 405);
    } catch (failure) {
      if (failure.status === 401) {
        clearSession();
        return response({ error: 'GitHub 登录已过期。请保留未发布内容，再回教师登录页重新登录。' }, 403);
      }
      return response({ error: failure.status ? failure.message : '暂时无法连接 GitHub，请稍后重试。' }, failure.status || 503);
    }
  };
})();
