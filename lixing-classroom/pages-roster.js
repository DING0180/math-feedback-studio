'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const form = byId('grant');
  const fields = byId('fields');
  const list = byId('teachers');
  const status = byId('status');
  let teachers = [];
  let version;
  let editedId = null;
  let busy = false;

  function message(value, failed = false) {
    status.textContent = value;
    status.classList.toggle('error', failed);
  }

  function toggleBusy(value) {
    busy = value;
    fields.disabled = busy || !version;
    byId('reload').disabled = busy;
    for (const button of list.querySelectorAll('button')) button.disabled = busy || !version;
  }

  function edit(row) {
    editedId = row?.id ?? null;
    form.reset();
    if (row) {
      byId('login').value = row.login;
      byId('display-name').value = row.displayName;
      byId('subjects').value = row.subjects.join('、');
    }
    byId('form-title').textContent = row ? '编辑任课教师' : '添加任课教师';
    byId('save').textContent = row ? '保存并发布' : '添加并发布';
    byId('cancel').hidden = !row;
    byId('login').focus();
  }

  function render() {
    list.replaceChildren();
    if (!teachers.length) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '尚未登记任课教师。';
      list.append(empty);
    }
    for (const row of teachers) {
      const entry = document.createElement('li');
      const details = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = row.displayName;
      const line = document.createElement('p');
      line.className = 'description';
      line.textContent = '@' + row.login + ' · ' + row.subjects.join('、');
      details.append(name, line);
      const actions = document.createElement('div');
      actions.className = 'actions';
      const update = document.createElement('button');
      update.type = 'button';
      update.textContent = '编辑';
      update.setAttribute('aria-label', '编辑' + row.displayName);
      update.addEventListener('click', () => edit(row));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '移除';
      remove.setAttribute('aria-label', '移除' + row.displayName);
      remove.addEventListener('click', () => {
        if (!window.confirm('移除' + row.displayName + '的发布权限？大屏将停止展示该账号提交的作业。')) return;
        save(teachers.filter(item => item.id !== row.id), '已移除这位教师。', editedId === row.id);
      });
      const teacherLink = document.createElement('a');
      const target = new URL('../../staff/', location.href);
      target.searchParams.set('teacher', row.id);
      teacherLink.href = target.href;
      teacherLink.textContent = '教师作业链接';
      teacherLink.setAttribute('aria-label', row.displayName + '的教师作业链接');
      actions.append(teacherLink, update, remove);
      entry.append(details, actions);
      list.append(entry);
    }
  }

  async function request(method = 'GET', rows) {
    const options = method === 'PUT' ? {
      method, headers: { 'Content-Type': 'application/json', 'If-Match': version },
      body: JSON.stringify({teachers: rows}),
    } : { cache: 'no-store' };
    const response = await fetch('/api/manage/roster', options);
    const body = await response.json();
    if (!response.ok) {
      if (response.status === 412) version = null;
      if (response.status === 401) location.replace(window.ClassroomPagesAdmin.loginURL('roster'));
      throw new Error(body.error || '操作失败，请重试。');
    }
    const etag = response.headers.get('ETag');
    if (!etag || !Array.isArray(body.teachers)) throw new Error('教师名单暂时无法载入。');
    teachers = body.teachers;
    version = etag;
    render();
  }

  async function load() {
    if (busy) return;
    toggleBusy(true);
    try {
      await request();
      if (editedId !== null && !teachers.some(row => row.id === editedId)) edit(null);
      message('已载入最新名单。');
    } catch (reason) {
      message(reason.message, true);
    } finally { toggleBusy(false); }
  }

  async function save(rows, success, resetForm) {
    if (busy || !version) return;
    toggleBusy(true);
    message('正在核对账号并发布…');
    try {
      await request('PUT', rows);
      if (resetForm) edit(null);
      message(success);
    } catch (reason) {
      message(reason.message, true);
    } finally { toggleBusy(false); }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const row = {
      login: byId('login').value.trim().replace(/^@/, ''),
      displayName: byId('display-name').value.trim(),
      subjects: byId('subjects').value.split(/[,，、\n]/).map(value => value.trim()).filter(Boolean),
    };
    if (editedId !== null) row.id = editedId;
    const rows = editedId === null ? [...teachers, row] : teachers.map(item => item.id === editedId ? row : item);
    save(rows, '名单已发布。现在可以把科任教师作业台的链接发给老师。', true);
  });
  byId('cancel').addEventListener('click', () => edit(null));
  byId('reload').addEventListener('click', load);
  byId('logout').addEventListener('click', async () => {
    await fetch('/api/manage/logout', { method: 'POST' });
    location.replace(window.ClassroomPagesAdmin.loginURL('roster'));
  });
  load();
})();
