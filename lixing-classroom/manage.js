'use strict';

const subjects = [
  ['subject', '科目', 'text', 80],
  ['start', '开始时间', 'time', 5],
  ['end', '结束时间', 'time', 5],
];
const definitions = [
  { key: 'schedule', title: '课表', rows: subjects, add: '添加课程', empty: '当天未安排课程。' },
  { key: 'duty', title: '值日生', limit: 2000, empty: '填写当天的值日分工、检查重点或其他提醒。' },
  {
    key: 'notices', title: '重要通知', add: '添加通知', empty: '当天暂无通知。',
    rows: [['title', '标题', 'text', 120], ['body', '内容', 'textarea', 1500]],
  },
  {
    key: 'homework', title: '作业', add: '添加作业', empty: '当天暂无作业。',
    hint: '英语、数学等分老师布置的作业可填写老师姓名。公用作业的老师一栏留空。',
    rows: [
      ['subject', '科目', 'text', 80], ['teacher', '老师（可选）', 'text', 80],
      ['task', '作业内容', 'textarea', 1000], ['due', '提交时间', 'text', 80],
    ],
  },
  { key: 'outfit', title: '服装', limit: 2000, empty: '填写临时服装调整。留空时，大屏按班级校服安排显示。' },
];

const elements = Object.fromEntries([
  'scope', 'date', 'weekday', 'date-picker', 'weekday-picker', 'sample', 'reload', 'editor',
  'scope-note', 'fields', 'tabs', 'status', 'publish', 'load-status', 'account', 'logout',
].map(id => [id, document.getElementById(id)]));
const panels = new Map();
const drafts = new Map();
const rosterDrafts = new Map();
let classroom;
let etag;
let selection;
let busy = false;
let leaving = false;
let nextScheduleNote = 0;
let dutyRoster;
let dutyWeek;

function el(tag, properties = {}, text = '') {
  const element = document.createElement(tag);
  Object.assign(element, properties);
  element.textContent = text;
  return element;
}

function dateInChongqing() {
  const pieces = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts();
  const date = Object.fromEntries(pieces.map(({ type, value }) => [type, value]));
  return [date.year, date.month, date.day].join('-');
}

function weekdayOf(date) {
  return String(new Date(date + 'T12:00:00Z').getUTCDay() || 7);
}

function moveDate(date, days) {
  const calendar = new Date(date + 'T12:00:00Z');
  calendar.setUTCDate(calendar.getUTCDate() + days);
  return calendar.toISOString().slice(0, 10);
}

function mondayOf(date) {
  return moveDate(date, 1 - Number(weekdayOf(date)));
}

function weekRange(week) {
  const format = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric',
  });
  return format.format(new Date(week)) + ' 至 ' + format.format(new Date(moveDate(week, 6)));
}

function renderDutyRoster() {
  if (!dutyRoster) return;
  dutyRoster.date.value = dutyWeek;
  dutyRoster.range.textContent = weekRange(dutyWeek);
  const names = rosterDrafts.get(dutyWeek) ?? classroom?.dutyRosters?.[dutyWeek] ?? [];
  dutyRoster.inputs.forEach((input, index) => { input.value = names[index] ?? ''; });
}

function selectDutyWeek(date) {
  dutyWeek = mondayOf(date || dutyWeek);
  renderDutyRoster();
  if (!selection) return;
  showDraftState(draftKey(selection.scope, selection.day));
  if (rosterDrafts.has(dutyWeek)) showStatus('所选值日周有尚未发布的名单。');
  else if (rosterDrafts.size) showStatus('其他值日周有未发布的草稿。');
  else if (drafts.has(draftKey(selection.scope, selection.day))) showStatus('当前所选安排有尚未发布的修改。');
  else showStatus('');
}

function captureDutyRoster() {
  if (!classroom || busy) return;
  const names = dutyRoster.inputs.map(input => input.value);
  const trimmed = names.map(name => name.trim()).filter(Boolean);
  const saved = classroom.dutyRosters?.[dutyWeek] ?? [];
  if (JSON.stringify(trimmed) === JSON.stringify(saved)) rosterDrafts.delete(dutyWeek);
  else rosterDrafts.set(dutyWeek, names);
  showDraftState(draftKey(selection.scope, selection.day));
  showStatus(rosterDrafts.has(dutyWeek) ? '所选值日周有尚未发布的名单。' : '');
}

function makeDutyRoster() {
  const block = el('div', { className: 'duty-roster' });
  const heading = el('div', { className: 'duty-roster-heading' });
  const title = el('div');
  const range = el('p', { className: 'duty-week-range', id: 'duty-week-range' });
  title.append(el('h3', {}, '每周名单'), range);
  const controls = el('div', { className: 'duty-week-controls' });
  const previous = el('button', { type: 'button' }, '上一周');
  const next = el('button', { type: 'button' }, '下一周');
  const current = el('button', { type: 'button' }, '本周');
  const date = el('input', { type: 'date' });
  date.setAttribute('aria-label', '选择值日周');
  date.setAttribute('aria-describedby', range.id);
  previous.addEventListener('click', () => selectDutyWeek(moveDate(dutyWeek, -7)));
  next.addEventListener('click', () => selectDutyWeek(moveDate(dutyWeek, 7)));
  current.addEventListener('click', () => selectDutyWeek(dateInChongqing()));
  date.addEventListener('change', () => selectDutyWeek(date.value));
  controls.append(previous, date, next, current);
  heading.append(title, controls);
  const fields = el('div', { className: 'duty-roster-inputs' });
  const inputs = [];
  for (let index = 1; index <= 5; index += 1) {
    const label = el('label', {}, '值日生 ' + index);
    const input = el('input', { type: 'text', maxLength: 80, placeholder: '姓名', autocomplete: 'off' });
    label.append(input);
    fields.append(label);
    inputs.push(input);
    input.addEventListener('input', captureDutyRoster);
  }
  block.append(heading, el('p', { className: 'description' }, '选择一周，填写最多五位值日生。大屏会在整周显示同一份名单。'), fields);
  dutyRoster = { date, range, inputs };
  dutyWeek = mondayOf(dateInChongqing());
  renderDutyRoster();
  return block;
}

function emptyValue(definition) {
  return definition.rows ? [] : '';
}

function draftKey(scope, day) {
  return scope + ':' + day;
}

function showStatus(message, error = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle('error', error);
}

function rowField(row, field) {
  return row.querySelector('[data-field=' + field + ']');
}

function lessonTimeErrors(course, courses, checkMissing) {
  const { start, end } = course;
  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;
  const missing = (input, name) => !validTime.test(input.value) && (checkMissing || input.dataset.edited === 'true')
    ? '请填写有效的' + name + '时间。' : '';
  const startError = missing(start, '开始');
  const endError = missing(end, '结束');
  if (startError || endError || !start.value || !end.value) return [startError, endError];
  if (end.value <= start.value) {
    return ['', '结束时间 ' + end.value + ' 必须晚于开始时间 ' + start.value + '。'];
  }
  const overlaps = courses.filter(other => other !== course
    && other.start.value && other.end.value && other.start.value < other.end.value
    && start.value < other.end.value && other.start.value < end.value);
  if (!overlaps.length) return ['', ''];
  const summaries = overlaps.map(other => '「' + other.subject + '」（' + other.start.value + '–' + other.end.value + '）');
  const message = '与' + summaries.join('、') + '时间重叠。';
  return [message, message];
}

function validateSchedule(panel, checkMissing = false) {
  if (panel.definition.key !== 'schedule') return null;
  const courses = [...panel.list.children].map((row, index) => ({
    start: rowField(row, 'start'),
    end: rowField(row, 'end'),
    subject: rowField(row, 'subject').value.trim() || '第 ' + (index + 1) + ' 节课',
    note: row.querySelector('.schedule-feedback'),
  }));
  let firstInvalid = null;
  for (const course of courses) {
    const errors = panel.fieldset.disabled ? ['', ''] : lessonTimeErrors(course, courses, checkMissing);
    [course.start, course.end].forEach((input, index) => {
      const message = errors[index];
      input.setCustomValidity(message);
      if (message) {
        input.setAttribute('aria-invalid', 'true');
        firstInvalid ??= input;
      } else {
        input.removeAttribute('aria-invalid');
      }
    });
    const feedback = [...new Set(errors.filter(Boolean))].join(' ');
    if (course.note.textContent !== feedback) course.note.textContent = feedback;
  }
  return firstInvalid;
}

function addRow(panel, entry = {}) {
  const row = el('div', { className: 'row ' + panel.definition.key });
  for (const [key, title, type, limit] of panel.definition.rows) {
    const label = el('label', {}, title);
    label.dataset.column = key;
    const input = el(type === 'textarea' ? 'textarea' : 'input');
    if (type === 'textarea') input.rows = 2;
    else input.type = type;
    input.dataset.field = key;
    input.maxLength = limit;
    input.value = entry[key] || '';
    if (['subject', 'task', 'title', 'start', 'end'].includes(key)) input.required = true;
    label.append(input);
    row.append(label);
  }
  const remove = el('button', { type: 'button', className: 'remove' }, '删除');
  remove.setAttribute('aria-label', '删除第 ' + (panel.list.querySelectorAll('.row').length + 1) + ' 条' + panel.definition.title);
  remove.addEventListener('click', () => {
    row.remove();
    panel.empty.hidden = Boolean(panel.list.querySelector('.row'));
    panel.add.focus();
    validateSchedule(panel);
    captureDraft(panel);
  });
  row.append(remove);
  if (panel.definition.key === 'schedule') {
    const note = el('p', { className: 'schedule-feedback', id: 'schedule-note-' + ++nextScheduleNote });
    note.setAttribute('aria-live', 'polite');
    rowField(row, 'start').setAttribute('aria-describedby', note.id);
    rowField(row, 'end').setAttribute('aria-describedby', note.id);
    row.append(note);
  }
  panel.list.append(row);
  panel.empty.hidden = true;
  return row;
}

function makePanel(definition) {
  const panel = { definition };
  const section = el('section', { className: 'panel', id: 'panel-' + definition.key });
  section.dataset.panel = definition.key;
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', 'tab-' + definition.key);
  panel.section = section;
  const heading = el('div', { className: 'heading' });
  heading.append(el('h2', {}, definition.title));
  const switchLabel = el('label', { className: 'check' }, '使用当天安排');
  panel.override = el('input', { type: 'checkbox' });
  panel.override.setAttribute('aria-label', '使用当天' + definition.title);
  switchLabel.prepend(panel.override);
  if (definition.key !== 'duty') heading.append(switchLabel);
  section.append(heading);
  if (definition.key === 'duty') {
    const notesHeading = el('div', { className: 'heading duty-notes-heading' });
    notesHeading.append(el('h3', {}, '值日说明'), switchLabel);
    section.append(
      makeDutyRoster(), notesHeading,
      el('p', { className: 'description' }, '补充说明按上方选择的日期或每周模板发布。'),
    );
  }
  panel.switchLabel = switchLabel;
  if (definition.hint) section.append(el('p', { className: 'description' }, definition.hint));

  panel.fieldset = el('fieldset');
  if (definition.rows) {
    panel.empty = el('p', { className: 'empty' }, definition.empty);
    panel.list = el('div');
    panel.add = el('button', { type: 'button' }, definition.add);
    panel.add.addEventListener('click', () => {
      addRow(panel).querySelector('input, textarea').focus();
      captureDraft(panel);
    });
    const actions = el('div', { className: 'row-actions' });
    actions.append(panel.add);
    panel.fieldset.append(panel.empty, panel.list, actions);
  } else {
    const label = el('label', { className: 'text-label' }, definition.key === 'duty' ? '说明内容' : definition.title);
    panel.text = el('textarea', { rows: 2, maxLength: definition.limit, placeholder: definition.empty });
    label.append(panel.text);
    panel.fieldset.append(label);
  }
  section.append(panel.fieldset);
  panel.override.addEventListener('change', () => {
    if (!panel.override.checked) fillPanel(panel, inheritedValue(definition));
    panel.fieldset.disabled = !panel.override.checked;
    validateSchedule(panel);
    captureDraft(panel);
  });
  return { panel, section };
}

function inheritedValue(definition) {
  return classroom.weekly[weekdayOf(selection.day)]?.[definition.key] ?? emptyValue(definition);
}

function fillPanel(panel, value) {
  if (panel.definition.rows) {
    panel.list.replaceChildren();
    panel.empty.hidden = Boolean(value.length);
    value.forEach(row => addRow(panel, row));
    validateSchedule(panel);
  } else {
    panel.text.value = value;
  }
}

function getPanelValue(panel) {
  if (!panel.definition.rows) return panel.text.value;
  return [...panel.list.querySelectorAll('.row')].map(row => Object.fromEntries(
    [...row.querySelectorAll('[data-field]')].map(input => [input.dataset.field, input.value]),
  ));
}

function baseDay() {
  const { scope, day } = selection;
  return (scope === 'date' ? classroom.days[day] : classroom.weekly[day]) ?? {};
}

function mergeDraft(base, draft) {
  const result = { ...base };
  for (const [field, value] of draft ?? []) {
    if (value === undefined) delete result[field];
    else result[field] = value;
  }
  return result;
}

function showDraftState(key) {
  const changes = drafts.get(key);
  for (const [field, panel] of panels) {
    panel.tab.classList.toggle('edited', Boolean(changes?.has(field)) || (field === 'duty' && rosterDrafts.has(dutyWeek)));
  }
}

function sameValue(left, right) {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((row, index) =>
      Object.entries(row).every(([key, value]) => right[index][key] === value),
    );
  }
  return left === right;
}

function captureDraft(panel) {
  if (!selection || busy || !panel) return;
  const field = panel.definition.key;
  const key = draftKey(selection.scope, selection.day);
  const changes = drafts.get(key) ?? new Map();
  const value = selection.scope === 'date' && !panel.override.checked ? undefined : getPanelValue(panel);
  const existing = baseDay()[field];
  if (sameValue(value, existing)) changes.delete(field);
  else changes.set(field, value);
  if (changes.size) drafts.set(key, changes);
  else drafts.delete(key);
  showDraftState(key);
  showStatus(changes.size ? '有尚未发布的修改。' : '');
}

function selectTab(field, focus = false) {
  for (const [key, panel] of panels) {
    const selected = key === field;
    panel.tab.setAttribute('aria-selected', String(selected));
    panel.tab.tabIndex = selected ? 0 : -1;
    panel.section.hidden = !selected;
    if (selected && focus) panel.tab.focus();
  }
}

function unsaved() {
  return drafts.size || rosterDrafts.size || (classroom && elements.sample.checked !== classroom.sample);
}

function renderSelection() {
  const dateMode = elements.scope.value === 'date';
  elements['date-picker'].hidden = !dateMode;
  elements['weekday-picker'].hidden = dateMode;
  if (dateMode && !elements.date.value) elements.date.value = dateInChongqing();
  selection = { scope: elements.scope.value, day: dateMode ? elements.date.value : elements.weekday.value };
  const { scope, day } = selection;
  const key = draftKey(scope, day);
  const existing = mergeDraft(baseDay(), drafts.get(key));
  for (const [name, panel] of panels) {
    const overrides = Object.hasOwn(existing, name);
    panel.switchLabel.hidden = !dateMode;
    panel.override.checked = overrides;
    panel.fieldset.disabled = dateMode && !overrides;
    fillPanel(panel, overrides ? existing[name] : (dateMode ? inheritedValue(panel.definition) : emptyValue(panel.definition)));
  }
  elements['scope-note'].textContent = dateMode
    ? '勾选「使用当天安排」即可编辑对应内容。取消勾选会恢复每周模板。'
    : '每周模板用于所有未单独设置的日期。';
  showDraftState(key);
  showStatus(drafts.has(key) || rosterDrafts.has(dutyWeek) ? '当前所选安排有尚未发布的修改。' : '');
}

async function latest() {
  elements.reload.disabled = true;
  const hadDraft = Boolean(unsaved());
  const hadClassroom = Boolean(classroom);
  try {
    const response = await fetch('/api/classroom', { cache: 'no-store' });
    if (!response.ok) throw new Error('暂时无法载入，请重试。');
    const next = await response.json();
    if (!classroom || elements.sample.checked === classroom.sample) elements.sample.checked = next.sample === true;
    classroom = next;
    etag = response.headers.get('etag');
    renderSelection();
    renderDutyRoster();
    elements.editor.hidden = false;
    elements['load-status'].hidden = true;
    if (hadClassroom) showStatus(hadDraft ? '已载入最新版并保留你的草稿。请核对修改后再发布。' : '已载入最新班级内容。');
  } catch (error) {
    if (classroom) showStatus(error.message, true);
    else elements['load-status'].textContent = error.message;
  } finally {
    elements.reload.disabled = false;
  }
}

async function publish(event) {
  event.preventDefault();
  if (busy || !selection || !etag) return;
  const invalidTime = validateSchedule(panels.get('schedule'), true);
  if (invalidTime) {
    selectTab('schedule');
    invalidTime.focus();
    showStatus('请先修正课表中标出的时间。', true);
    return;
  }
  const invalid = elements.editor.querySelector('input:invalid, textarea:invalid');
  if (invalid) {
    selectTab(invalid.closest('[data-panel]').dataset.panel);
    invalid.reportValidity();
    return;
  }
  const { scope, day } = selection;
  const snapshot = draftKey(scope, day);
  const weekSnapshot = dutyWeek;
  const value = mergeDraft(baseDay(), drafts.get(snapshot));
  const candidate = {
    weekly: { ...classroom.weekly },
    days: { ...classroom.days },
    dutyRosters: { ...classroom.dutyRosters },
    sample: elements.sample.checked,
  };
  if (rosterDrafts.has(weekSnapshot)) {
    candidate.dutyRosters[weekSnapshot] = rosterDrafts.get(weekSnapshot).map(name => name.trim()).filter(Boolean);
  }
  const target = scope === 'date' ? candidate.days : candidate.weekly;
  if (Object.keys(value).length) target[day] = value;
  else delete target[day];

  busy = true;
  const before = [];
  for (const control of [elements.scope, elements.date, elements.weekday, elements.sample, elements.reload, elements.logout, ...elements.editor.querySelectorAll('input, textarea, button, fieldset')]) {
    before.push([control, control.disabled]);
    control.disabled = true;
  }
  showStatus('正在发布…');
  try {
    const response = await fetch('/api/classroom', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': etag, 'X-Classroom-Editor': '1' },
      body: JSON.stringify(candidate),
    });
    const result = await response.json();
    if (response.status === 401) throw new Error('登录已过期。请在新标签页重新登录后，再回到这里发布。草稿仍在。');
    if (!response.ok) throw new Error(result.error || '发布失败，请重试。');
    classroom = result;
    etag = response.headers.get('etag');
    drafts.delete(snapshot);
    rosterDrafts.delete(weekSnapshot);
    renderSelection();
    renderDutyRoster();
    showStatus(unsaved() ? '已发布当前内容，其他日期或值日周的草稿仍保留。' : '已发布。教室大屏会自动同步。');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    for (const [control, wasDisabled] of before) control.disabled = wasDisabled;
    busy = false;
  }
}

elements.date.value = dateInChongqing();
elements.weekday.value = weekdayOf(elements.date.value);
for (const definition of ['schedule', 'homework', 'duty', 'notices', 'outfit'].map(key => definitions.find(item => item.key === key))) {
  const { panel, section } = makePanel(definition);
  panels.set(definition.key, panel);
  panel.tab = el('button', { type: 'button', id: 'tab-' + definition.key }, definition.title);
  panel.tab.setAttribute('role', 'tab');
  panel.tab.setAttribute('aria-controls', section.id);
  panel.tab.addEventListener('click', () => selectTab(definition.key));
  elements.tabs.append(panel.tab);
  elements.fields.append(section);
}
selectTab('schedule');
elements.tabs.addEventListener('keydown', event => {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const entries = [...panels];
  const index = entries.findIndex(([, panel]) => panel.tab === event.target);
  if (index < 0) return;
  event.preventDefault();
  const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : (index + direction + entries.length) % entries.length;
  selectTab(entries[next][0], true);
});
for (const control of [elements.scope, elements.date, elements.weekday]) {
  control.addEventListener('change', () => { if (classroom) renderSelection(); });
}
elements.editor.addEventListener('input', event => {
  const panel = panels.get(event.target.closest('[data-panel]')?.dataset.panel);
  if (event.target.type === 'checkbox' || !panel || event.target.closest('.duty-roster')) return;
  if (event.target.type === 'time') event.target.dataset.edited = 'true';
  validateSchedule(panel);
  captureDraft(panel);
});
elements.sample.addEventListener('change', () => showStatus('演示标记的修改尚未发布。'));
elements.reload.addEventListener('click', latest);
elements.editor.addEventListener('submit', publish);
elements.logout.addEventListener('click', async () => {
  if (unsaved() && !window.confirm('尚有未发布的草稿。退出会丢失这些修改，确定退出？')) return;
  elements.logout.disabled = true;
  try {
    const response = await fetch('/api/manage/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Classroom-Editor': '1' },
      body: '{}',
    });
    if (!response.ok) throw new Error('暂时无法退出，请重试。');
    leaving = true;
    location.replace(window.ClassroomPagesAdmin.loginURL('content'));
  } catch (error) {
    showStatus(error.message, true);
    elements.logout.disabled = false;
  }
});
window.addEventListener('beforeunload', event => {
  if (!leaving && unsaved()) event.preventDefault();
});
fetch('/api/manage/session')
  .then(response => response.ok ? response.json() : null)
  .then(identity => {
    if (!identity) return;
    elements.account.textContent = identity.username;
    if (identity.canManageTeachers === true && !window.ClassroomPagesAdmin) {
      const link = el('a', { href: '/manage/teachers/' }, '任课教师账号');
      document.querySelector('.site-nav')?.append(link);
    }
  })
  .catch(() => {});
latest();
