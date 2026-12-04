'use strict';

(() => {
  const el = id => document.getElementById(id);
  const form = el('composer');
  const teacherField = el('teacher');
  const subjectField = el('subject');
  const day = el('day');
  const rows = el('rows');
  const repository = window.ClassroomPagesConfig?.repository;
  const sessionPrefix = 'lixing:homework:' + location.pathname + ':';
  let roster = [];
  let previousScope = '';

  function stored(key) {
    try { return JSON.parse(sessionStorage.getItem(sessionPrefix + key)); }
    catch { return null; }
  }

  function remember(key, value) {
    try { sessionStorage.setItem(sessionPrefix + key, JSON.stringify(value)); }
    catch { el('draft-hint').textContent = '此浏览器无法保存草稿，离开前请保留作业文字。'; }
  }

  const lastSelection = stored('selection') || {};
  const linkedTeacher = new URLSearchParams(location.search).get('teacher');
  const preferredId = linkedTeacher === null ? String(lastSelection.teacher || '') : linkedTeacher;
  const reuseSelection = preferredId === String(lastSelection.teacher || '');
  const schoolDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date());
  day.value = reuseSelection && /^\d{4}-\d{2}-\d{2}$/.test(lastSelection.date) ? lastSelection.date : schoolDate;

  function teacher() {
    return roster.find(item => String(item.id) === teacherField.value);
  }

  function items() {
    return [...rows.children].map(row => ({
      task: row.querySelector('.task-text').value,
      due: row.querySelector('.due').value,
    }));
  }

  function numberRows() {
    [...rows.children].forEach((row, index) => {
      row.querySelector('legend').textContent = '作业 ' + (index + 1);
      const remove = row.querySelector('.remove');
      remove.setAttribute('aria-label', '移除作业 ' + (index + 1));
      remove.hidden = rows.children.length === 1;
    });
    el('add').disabled = rows.children.length >= 40;
  }

  function addRow(item = {}) {
    const row = el('task-template').content.firstElementChild.cloneNode(true);
    const task = row.querySelector('.task-text');
    task.value = item.task || '';
    row.querySelector('.due').value = item.due || '';
    row.querySelector('.remove').addEventListener('click', () => {
      const neighbor = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      numberRows();
      changed();
      neighbor?.querySelector('.task-text').focus();
    });
    rows.append(row);
    return task;
  }

  function resetHandoff() {
    el('handoff').hidden = true;
    el('payload').value = '';
    el('feedback').textContent = '';
  }

  function changed() {
    resetHandoff();
    if (previousScope) remember(previousScope, items());
  }

  function switchScope() {
    const selected = teacher();
    const subject = subjectField.value;
    const scope = JSON.stringify([selected?.id || '', subject, day.value]);
    if (scope !== previousScope) {
      const previous = items();
      if (previousScope) remember(previousScope, previous);
      // Preserve a draft begun before choosing the teaching account.
      const wasUnassigned = previousScope && !JSON.parse(previousScope)[0];
      const draft = stored(scope) || (wasUnassigned && selected ? previous : []);
      rows.replaceChildren();
      if (Array.isArray(draft) && draft.length) draft.slice(0, 40).forEach(item => addRow(item || {}));
      else addRow();
      numberRows();
      previousScope = scope;
      resetHandoff();
    }
    const ready = Boolean(selected && subject && day.value);
    el('publish').disabled = !ready;
    el('withdraw').disabled = !ready;
    const hint = el('identity-hint');
    hint.hidden = !selected;
    hint.textContent = selected ? '请使用 GitHub 账号 @' + selected.login + ' 确认提交。' : '';
    if (selected) remember('selection', { teacher: selected.id, subject, date: day.value });
  }

  function subjects(preferred) {
    const list = teacher()?.subjects || [];
    subjectField.replaceChildren();
    if (list.length) {
      list.forEach(name => subjectField.add(new Option(name, name)));
      if (list.includes(preferred)) subjectField.value = preferred;
    } else {
      subjectField.add(new Option('请先选择任课教师', ''));
    }
    subjectField.disabled = !list.length;
    switchScope();
  }

  async function loadRoster() {
    el('retry').hidden = true;
    el('roster-admin').hidden = true;
    el('roster-status').textContent = '正在读取任课名单…';
    try {
      if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '')) throw new Error('config');
      const response = await fetch('../data/staff.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('roster');
      const data = await response.json();
      if (!Array.isArray(data.teachers)) throw new Error('roster');
      roster = data.teachers.filter(item => Number.isSafeInteger(item?.id) && item.id > 0 &&
        typeof item.login === 'string' && typeof item.displayName === 'string' &&
        Array.isArray(item.subjects) && item.subjects.length && item.subjects.every(name => typeof name === 'string' && name.trim()));
      teacherField.replaceChildren(new Option(roster.length ? '请选择你的账号' : '尚未登记教师', ''));
      roster.forEach(item => teacherField.add(new Option(item.displayName + ' · @' + item.login, String(item.id))));
      if (roster.some(item => String(item.id) === preferredId)) teacherField.value = preferredId;
      teacherField.disabled = !roster.length;
      el('roster-status').textContent = !roster.length ? '管理员登记你的 GitHub 账号和任教学科后，即可发布作业。'
        : linkedTeacher !== null && !teacher() ? '这条链接对应的账号还未登记，请核对任课名单。' : '';
      el('roster-admin').hidden = Boolean(roster.length);
      subjects(reuseSelection ? lastSelection.subject : '');
    } catch {
      teacherField.replaceChildren(new Option('名单暂未载入', ''));
      el('roster-status').textContent = '暂时无法读取任课名单，请稍后重试。';
      el('retry').hidden = false;
    }
  }

  function handoff(withdraw = false) {
    const selected = teacher();
    const date = day.value;
    if (!selected || !selected.subjects.includes(subjectField.value) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const homework = withdraw ? [] : items().map(item => ({ task: item.task.trim(), due: item.due.trim() }));
    const missingTask = homework.findIndex(item => !item.task);
    if (missingTask !== -1) {
      const input = rows.children[missingTask].querySelector('.task-text');
      input.setCustomValidity('请填写任务要求。');
      input.reportValidity();
      return;
    }
    const subject = subjectField.value;
    if (withdraw && !window.confirm('要撤下 ' + date + ' ' + selected.displayName + '的' + subject + '作业吗？下一步需在 GitHub 确认。')) return;

    const record = { version: 1, date, subject, authorId: selected.id, homework };
    const fence = '`'.repeat(3);
    const body = fence + 'json\n' + JSON.stringify(record, null, 2) + '\n' + fence;
    if (body.length > 65536) {
      el('feedback').textContent = '整份作业超过 GitHub 正文长度限制，请缩短内容再发布。';
      return;
    }
    const url = new URL('https://github.com/' + repository + '/issues/new');
    url.searchParams.set('title', 'LixingHW ' + date);
    const shortUrl = url.href;
    url.searchParams.set('body', body);
    remember(previousScope, items());
    if (url.href.length <= 6500) {
      location.assign(url.href);
      return;
    }
    el('payload').value = body;
    el('github-new').href = shortUrl;
    el('handoff').hidden = false;
    el('handoff').scrollIntoView({ block: 'center' });
    el('copy').focus({ preventScroll: true });
  }

  form.addEventListener('submit', event => { event.preventDefault(); handoff(); });
  rows.addEventListener('input', event => { event.target.setCustomValidity(''); changed(); });
  el('withdraw').addEventListener('click', () => handoff(true));
  el('add').addEventListener('click', () => {
    if (rows.children.length >= 40) return;
    const input = addRow();
    numberRows();
    changed();
    input.focus();
  });
  el('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(el('payload').value);
      el('feedback').textContent = '正文已复制，请前往 GitHub 粘贴并确认。';
    } catch {
      el('payload').focus();
      el('payload').select();
      el('feedback').textContent = '请使用系统的复制功能复制所选正文。';
    }
  });
  teacherField.addEventListener('change', () => subjects(''));
  subjectField.addEventListener('change', switchScope);
  day.addEventListener('change', switchScope);
  el('retry').addEventListener('click', loadRoster);
  switchScope();
  loadRoster();
})();
