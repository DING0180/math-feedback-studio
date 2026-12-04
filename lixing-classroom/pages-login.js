'use strict';

const admin = window.ClassroomPagesAdmin;
const form = document.getElementById('teacher-login-form');
const tokenField = document.getElementById('github-token');
const status = document.getElementById('login-status');
const button = document.getElementById('login-submit');
document.getElementById('github-repository').textContent = admin.repository?.split('/').at(-1) || '本页面的仓库';
const destination = admin.destination(new URLSearchParams(location.search).get('next'));
admin.resume().then(active => {
  if (active) location.replace(destination);
}).catch(failure => {
  status.textContent = failure.status ? failure.message : '暂时无法验证 GitHub 账号，请重试。';
  status.classList.add('error');
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  button.disabled = true;
  status.textContent = '正在验证 GitHub 权限…';
  status.classList.remove('error');
  try {
    await admin.signIn(tokenField.value);
    tokenField.value = '';
    location.replace(destination);
  } catch (failure) {
    status.textContent = failure.status ? failure.message : '暂时无法连接 GitHub，请稍后重试。';
    status.classList.add('error');
    tokenField.select();
  } finally {
    button.disabled = false;
  }
});
