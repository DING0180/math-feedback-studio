(function () {
  'use strict';

  const entrance = new URL('./manage/', document.currentScript.src);

  function open(dialog) {
    if (dialog.open) return;
    dialog.classList.add('lx-teacher-dialog');
    dialog.setAttribute('aria-labelledby', 'pages-teacher-heading');

    const header = document.createElement('header');
    header.className = 'lx-teacher-header';
    const title = document.createElement('h2');
    title.id = 'pages-teacher-heading';
    title.textContent = '教师后台';
    const close = document.createElement('button');
    close.className = 'lx-teacher-secondary';
    close.type = 'button';
    close.textContent = '关闭';
    close.addEventListener('click', () => dialog.close());
    header.append(title, close);

    const intro = document.createElement('p');
    intro.className = 'lx-teacher-intro';
    intro.textContent = '教师可授权发布班务内容与主页排版。教室电脑的扫码解锁由独立部署的教室服务提供。';

    const manage = document.createElement('a');
    manage.className = 'lx-teacher-manage';
    manage.href = entrance.href;
    manage.target = '_top';
    manage.textContent = '进入教师后台 ↗';

    dialog.replaceChildren(header, intro, manage);
    dialog.showModal();
  }

  window.LixingTeacher = Object.freeze({ open });
}());
