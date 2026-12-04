// A teacher publishes only under the numeric GitHub identity attached to the issue.
const interval = 180_000;
const maxBody = 65_536;
const slotKey = (teacher, subject) => JSON.stringify([teacher, subject]);

function teacherRoster(value) {
  if (!Array.isArray(value?.teachers)) throw new Error('Invalid teacher roster');
  return value.teachers.filter(teacher => Number.isSafeInteger(teacher?.id) && teacher.id > 0 &&
    typeof teacher.login === 'string' && /^[A-Za-z0-9-]{1,39}$/.test(teacher.login) &&
    typeof teacher.displayName === 'string' && teacher.displayName.trim() && teacher.displayName.length <= 80 &&
    Array.isArray(teacher.subjects) && teacher.subjects.length > 0 && teacher.subjects.length <= 20 &&
    teacher.subjects.every(subject => typeof subject === 'string' && subject.trim() && subject.length <= 80));
}

function cleanTasks(list) {
  if (!Array.isArray(list) || list.length > 40) return null;
  const tasks = [];
  for (const row of list) {
    if (typeof row?.task !== 'string' || (row.due !== undefined && typeof row.due !== 'string')) return null;
    const task = row.task.trim(), due = (row.due ?? '').trim();
    if (!task || task.length > 1000 || due.length > 80) return null;
    tasks.push({ task, due });
  }
  return tasks;
}

function latestIssues(issues, repository, date, roster) {
  const teachers = new Map(roster.map(teacher => [teacher.id, teacher]));
  const latest = new Map();
  const source = 'https://api.github.com/repos/' + repository.toLowerCase();
  for (const issue of issues) {
    const teacher = teachers.get(issue?.user?.id);
    if (!teacher || issue.pull_request || issue.repository_url?.toLowerCase() !== source ||
        issue.title !== 'LixingHW ' + date || !Number.isSafeInteger(issue.number) || issue.number < 1 ||
        typeof issue.body !== 'string' || issue.body.length > maxBody) continue;
    const body = issue.body.trim();
    const fenced = /^\x60{3}json[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}$/i.exec(body);
    let data;
    try { data = JSON.parse(fenced ? fenced[1] : body); } catch { continue; }
    if (data?.version !== 1 || data.date !== date || !teacher.subjects.includes(data.subject) ||
        (data.authorId !== undefined && data.authorId !== teacher.id)) continue;
    const homework = cleanTasks(data.homework);
    if (!homework) continue;
    const key = slotKey(teacher.id, data.subject);
    if ((latest.get(key)?.number ?? 0) >= issue.number) continue;
    latest.set(key, { id: teacher.id, subject: data.subject, homework, number: issue.number });
  }
  return [...latest.values()].sort((a, b) => a.number - b.number);
}

async function searchDay(repository, date, roster, signal, authorsOnly = false) {
  const url = new URL('https://api.github.com/search/issues');
  let query = 'repo:' + repository + ' is:issue in:title "LixingHW ' + date + '"';
  if (authorsOnly) {
    query += ' (' + roster.map(t => 'author:' + t.login).join(' OR ') + ')';
    url.searchParams.set('advanced_search', 'true');
  }
  url.searchParams.set('q', query);
  url.searchParams.set('sort', 'created');
  url.searchParams.set('order', 'desc');
  url.searchParams.set('per_page', '100');
  const issues = [];
  let total = 0;
  for (let page = 1; page === 1 || (page - 1) * 100 < total; page++) {
    url.searchParams.set('page', String(page));
    const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) {
      const retry = Number(response.headers.get('retry-after')) || 0;
      const resetAt = response.headers.get('x-ratelimit-remaining') === '0'
        ? Number(response.headers.get('x-ratelimit-reset')) * 1000 : 0;
      throw Object.assign(new Error('Issue read failed'), { retryAt: Math.max(Date.now() + retry * 1000, resetAt) });
    }
    const result = await response.json();
    if (!Array.isArray(result.items) || !Number.isInteger(result.total_count) || result.total_count < 0 ||
        result.incomplete_results) throw new Error('Incomplete issue search');
    // Keep a noisy public issue tracker from crowding out the registered teachers.
    // GitHub supports up to five ORs per search; numeric IDs are still checked below.
    if (page === 1 && !authorsOnly && result.total_count > 100) {
      const posts = [];
      for (let i = 0; i < roster.length; i += 6) {
        posts.push(...await searchDay(repository, date, roster.slice(i, i + 6), signal, true));
      }
      return posts;
    }
    if (result.total_count > 1000) throw new Error('Incomplete issue search');
    total = result.total_count;
    issues.push(...result.items);
  }
  // GitHub can shift items between pages while a teacher is posting. Retain the
  // last complete result if a moving page has skipped or duplicated an issue.
  if (new Set(issues.map(issue => issue.number)).size !== total) throw new Error('Issue search changed');
  return latestIssues(issues, repository, date, roster);
}

export function createHomeworkFeed(repository, onChange) {
  const rosterURL = new URL('./data/staff.json', import.meta.url);
  const key = rosterURL.pathname + '#' + repository + ':homework-v1';
  let date = '', next = 0, active, message = '';
  let roster = [], publications = [];
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* Cache is optional. */ }

  function merge(forDate, baseline = []) {
    if (forDate !== date || !publications.length) return baseline;
    const teachers = new Map(roster.map(teacher => [teacher.id, teacher]));
    const replacements = new Map();
    for (const post of publications) {
      const teacher = teachers.get(post.id);
      if (!teacher?.subjects.includes(post.subject)) continue;
      const name = teacher.displayName;
      replacements.set(slotKey(name, post.subject), post.homework.map(row => ({
        ...row, subject: post.subject, teacher: name,
      })));
    }
    if (!replacements.size) return baseline;
    const rows = [], written = new Set();
    for (const row of baseline) {
      const key = slotKey(row.teacher, row.subject);
      if (!replacements.has(key)) rows.push(row);
      else if (!written.has(key)) {
        rows.push(...replacements.get(key));
        written.add(key);
      }
    }
    for (const [key, additions] of replacements) if (!written.has(key)) rows.push(...additions);
    return rows;
  }

  function persist() {
    saved = { date, roster, publications };
    try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* In-memory state is still usable. */ }
  }

  function refresh(forDate) {
    if (!repository) return;
    if (forDate !== date) {
      active?.abort();
      active = null;
      date = forDate;
      roster = []; publications = []; next = 0; message = '';
      if (saved?.date === date) {
        try {
          roster = teacherRoster({ teachers: saved.roster });
          publications = saved.publications.filter(post => Number.isSafeInteger(post?.id) && cleanTasks(post.homework));
        } catch { publications = []; }
      }
    }
    if (active || Date.now() < next) return;
    const controller = new AbortController();
    active = controller;
    next = Date.now() + interval;
    const timeout = setTimeout(() => controller.abort(), 20000);
    async function synchronize() {
      const before = JSON.stringify([roster, publications, message]);
      try {
        const res = await fetch(rosterURL, { signal: controller.signal, cache: 'no-cache' });
        if (!res.ok) throw new Error('Roster read failed');
        const updatedRoster = teacherRoster(await res.json());
        if (active !== controller) return;
        // Revoke removed teachers/subjects even if the subsequent issue request fails.
        roster = updatedRoster;
        const allowed = new Map(roster.map(t => [t.id, t.subjects]));
        publications = publications.filter(post => allowed.get(post.id)?.includes(post.subject));
        const posts = roster.length ? await searchDay(repository, forDate, roster, controller.signal) : [];
        if (active !== controller) return;
        publications = posts;
        message = '';
      } catch (error) {
        if (active !== controller) return;
        message = '科任作业暂未同步';
        if (Number.isFinite(error?.retryAt)) next = Math.max(next, error.retryAt);
      } finally {
        clearTimeout(timeout);
        if (active === controller) {
          active = null;
          if (before !== JSON.stringify([roster, publications, message])) {
            persist();
            onChange();
          }
        }
      }
    }
    void synchronize();
  }

  return { merge, refresh, get status() { return message; } };
}
