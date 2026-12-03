const sizeKey = 'lixing-homework-reader-size';
const sizeChoices = [['standard', '标准'], ['large', '大字']];
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', weekday: 'long',
});

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function control(label, className) {
  const button = element('button', className, label);
  button.type = 'button';
  return button;
}

function preference() {
  try {
    return localStorage.getItem(sizeKey) === 'standard' ? 'standard' : 'large';
  } catch {
    return 'large';
  }
}

function labelGroup(label, className) {
  const group = element('div', className);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  return group;
}

function formatDate(key) {
  if (!key) return '';
  const date = new Date(`${key}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

function renderOptions(group, choices, selected, choose) {
  const buttons = choices.map(([value, label]) => {
    const button = control(label, 'reader-chip');
    button.value = value;
    button.setAttribute('aria-pressed', String(value === selected));
    button.addEventListener('click', () => choose(value));
    return button;
  });
  group.replaceChildren(...buttons);
}

function assignmentContent(subject, items) {
  const section = element('section', 'reader-subject');
  section.append(element('h3', 'reader-subject-title', subject));
  const groups = new Map();
  for (const item of items) {
    const teacher = item.teacher || '';
    if (!groups.has(teacher)) groups.set(teacher, []);
    groups.get(teacher).push(item);
  }
  for (const [teacher, assignments] of groups) {
    const group = element('div', 'reader-teacher-group');
    group.append(element('h4', 'reader-teacher-name', teacher || '全班'));
    const list = element('ul', 'reader-tasks');
    for (const item of assignments) {
      const row = element('li', 'reader-task');
      row.append(element('span', 'reader-task-text', item.task));
      if (item.due) row.append(element('span', 'reader-due', `截止 ${item.due}`));
      list.append(row);
    }
    group.append(list);
    section.append(group);
  }
  return section;
}

function createReader(dialog, trigger) {
  const header = element('header', 'reader-header');
  const heading = element('div', 'reader-heading');
  const title = element('h2', 'reader-title', '今日作业');
  title.id = 'homework-reader-title';
  const meta = element('p', 'reader-meta');
  meta.setAttribute('aria-live', 'polite');
  const actions = element('div', 'reader-actions');
  const sizeControl = labelGroup('阅读字号', 'reader-size');
  const close = control('收起', 'reader-close');
  close.autofocus = true;
  heading.append(title, meta);
  actions.append(sizeControl, close);
  header.append(heading, actions);

  const filters = element('div', 'reader-filters');
  const subjects = labelGroup('学科', 'reader-options');
  const teachers = labelGroup('老师', 'reader-options reader-teachers');
  const body = element('div', 'reader-scroll');
  body.tabIndex = 0;
  body.setAttribute('role', 'region');
  body.setAttribute('aria-label', '作业内容');
  filters.append(subjects, teachers);
  dialog.classList.add('homework-reader');
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.replaceChildren(header, filters, body);

  let grouped = new Map();
  let day = '';
  let subject = '';
  let teacher = '';
  const sizeButtons = sizeChoices.map(([value, label]) => {
    const button = control(label, 'reader-size-button');
    button.value = value;
    button.addEventListener('click', () => {
      applySize(value);
      try { localStorage.setItem(sizeKey, value); } catch {}
    });
    sizeControl.append(button);
    return button;
  });

  function applySize(value) {
    dialog.dataset.readerSize = value;
    for (const button of sizeButtons) button.setAttribute('aria-pressed', String(button.value === value));
  }
  applySize(preference());

  function updateView(preserveScroll) {
    const previousScroll = body.scrollTop;
    const previousFilterScroll = filters.scrollTop;
    const focused = document.activeElement;
    const focusedGroup = [subjects, teachers].find(group => group.contains(focused));
    if (subject && !grouped.has(subject)) subject = '';
    const teacherNames = subject
      ? [...new Set(grouped.get(subject).map(item => item.teacher).filter(Boolean))]
      : [];
    if (!teacherNames.includes(teacher)) teacher = '';

    filters.hidden = !grouped.size;
    renderOptions(subjects, [['', '全部学科'], ...[...grouped.keys()].map(name => [name, name])], subject, value => {
      if (subject !== value) teacher = '';
      subject = value;
      updateView(false);
    });
    teachers.hidden = teacherNames.length < 2 && !teacher;
    if (!teachers.hidden) {
      renderOptions(teachers, [['', '全部老师'], ...teacherNames.map(name => [name, name])], teacher, value => {
        teacher = value;
        updateView(false);
      });
    }

    const shown = subject ? [[subject, grouped.get(subject)]] : grouped;
    const sections = [];
    let count = 0;
    for (const [name, tasks] of shown) {
      const visible = teacher ? tasks.filter(item => !item.teacher || item.teacher === teacher) : tasks;
      count += visible.length;
      sections.push(assignmentContent(name, visible));
    }
    if (!count) sections.push(element('p', 'reader-empty', '当天暂无已发布作业。'));
    body.replaceChildren(...sections);
    const description = [day, count ? `${count} 项作业` : ''].filter(Boolean).join(' · ');
    if (meta.textContent !== description) meta.textContent = description;
    body.scrollTop = preserveScroll ? previousScroll : 0;
    if (preserveScroll) filters.scrollTop = previousFilterScroll;

    if (focusedGroup) {
      const group = focusedGroup.hidden ? subjects : focusedGroup;
      const matchingButton = group === focusedGroup
        ? [...group.querySelectorAll('button')].find(option => option.value === focused.value) : null;
      const button = filters.hidden ? close : matchingButton ?? group.querySelector('[aria-pressed="true"]');
      button?.focus({ preventScroll: true });
    }
  }

  trigger.addEventListener('click', () => {
    if (dialog.open) return;
    subject = '';
    teacher = '';
    updateView(false);
    dialog.showModal();
    close.focus({ preventScroll: true });
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (!dialog.open && trigger.isConnected) trigger.focus({ preventScroll: true });
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });

  return (homework, dateKey) => {
    grouped = new Map();
    day = formatDate(dateKey);
    for (const item of homework) {
      if (!grouped.has(item.subject)) grouped.set(item.subject, []);
      grouped.get(item.subject).push(item);
    }
    if (dialog.open) updateView(true);
  };
}

const dialog = document.querySelector('#homework-reader');
const trigger = document.querySelector('#homework-expand');
const updateHomework = dialog && trigger ? createReader(dialog, trigger) : null;

export function setReaderHomework(homework, dateKey) {
  updateHomework?.(homework, dateKey);
}
