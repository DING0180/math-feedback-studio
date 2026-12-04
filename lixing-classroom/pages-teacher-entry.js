(function () {
  'use strict';

  const base = new URL('.', document.currentScript.src);

  function open(dialog) {
    if (dialog.open) return;
    dialog.classList.add('lx-teacher-dialog');
    dialog.setAttribute('aria-labelledby', 'pages-teacher-heading');

    const header = document.createElement('header');
    header.className = 'lx-teacher-header';
    const title = document.createElement('h2');
    title.id = 'pages-teacher-heading';
    title.textContent = '教师入口';
    const close = document.createElement('button');
    close.className = 'lx-teacher-secondary';
    close.type = 'button';
    close.textContent = '关闭';
    close.addEventListener('click', () => dialog.close());
    header.append(title, close);

    const links = document.createElement('nav');
    links.className = 'lx-teacher-form';
    links.setAttribute('aria-label', '选择工作台');
    for (const [path, label] of [['staff/', '科任教师 · 布置作业'], ['manage/', '管理员 · 管理班务与排版']]) {
      const link = document.createElement('a');
      link.className = 'lx-teacher-manage';
      link.href = new URL(path, base).href;
      link.target = '_top';
      link.textContent = label;
      links.append(link);
    }
    dialog.replaceChildren(header, links);
    dialog.showModal();
  }

  window.LixingTeacher = Object.freeze({ open });
}());
