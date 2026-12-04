import { createHomeworkFeed } from './pages-homework-feed.js?v=462b8e65bc08';
import { formatSchoolDate, openNotice, openPanel, uniformGroups, updateOpenPanel } from './panels.js?v=06087a575043';
import { setReaderHomework } from './homework-reader.js?v=cdd0a603ba9c';
import { createScheduleFollower } from './schedule-clock.js?v=d7b894a0650d';

const el = id => document.getElementById(id);
const clockParts = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});
const emptyDay = {schedule:[], homework:[], notices:[], duty:'', outfit:''};
const cacheKey = new URL('./data/classroom.json', import.meta.url).pathname + '#cached-v1';
let records, revision = '', day = emptyDay, dateKey = '', minutes = -1;
let activeSession = null, currentCourse = -1, nextCourse = -1;
let loading = false;
let noticeRows = new Map();
let noticeDetailId = 0;
let noticeSlides = [];
const noticePositions = new WeakMap();
const noticeIndexEntries = new WeakMap();
let activeNoticeRow;
let requestedNoticeRow;
let currentNoticeIndexButton;
const noticeViewport = el('notices-scroll');
const noticeList = el('notice-rows');
const noticeNav = el('notice-nav');
const noticeIndex = el('notice-index');
const noticePrevious = el('notice-prev');
const noticeNext = el('notice-next');
const noticePage = el('notice-page');
const reducedNoticeMotion = matchMedia('(prefers-reduced-motion: reduce)');
const lessonList = el('schedule-scroll');
const followSchedule = createScheduleFollower(lessonList);

function node(tag, text, className) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (className) n.className = className;
  return n;
}
function shanghaiTime() {
  const t = Object.fromEntries(clockParts.formatToParts().map(p => [p.type, p.value]));
  const date = [t.year,t.month,t.day].join('-');
  const weekday = new Date(date+'T12:00:00Z').getUTCDay();
  return {date, weekday, year:t.year, month:+t.month, day:+t.day,
    clock:t.hour+':'+t.minute, minutes:+t.hour*60 + +t.minute};
}
function toMinute(time) {
  const [h,m] = time.split(':').map(Number);
  return h*60+m;
}
function schoolWeekDate(dateKey, weekday) {
  const date = new Date(dateKey+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + (weekday || 7) - (date.getUTCDay() || 7));
  return date.toISOString().slice(0,10);
}
function weekOutfit(weekday) {
  const key = schoolWeekDate(dateKey, weekday);
  return records?.days?.[key]?.outfit ?? records?.weekly?.[String(weekday || 7)]?.outfit;
}
const homeworkFeed = createHomeworkFeed("DING0180/math-feedback-studio", () => tick(true));

function applyDay(t) {
  const monday = schoolWeekDate(t.date, 1);
  day = {...emptyDay, ...records?.weekly?.[String(t.weekday || 7)], ...records?.days?.[t.date]};
  day.homework = homeworkFeed.merge(t.date, day.homework);
  day.dutyRoster = records?.dutyRosters?.[monday] ?? [];
  day.dutyWeek = [monday, schoolWeekDate(t.date, 7)];
  day.schedule = [...day.schedule].sort((a,b) => a.start.localeCompare(b.start));
  currentCourse = -2;
  nextCourse = -2;
}
function renderAssignments() {
  const box = el('homework-rows');
  const oldScroll = el('homework-scroll').scrollTop;
  box.replaceChildren();
  const groups = new Map();
  for (const item of day.homework) {
    if (!groups.has(item.subject)) groups.set(item.subject, new Map());
    const teachers = groups.get(item.subject), name = item.teacher || '全班';
    if (!teachers.has(name)) teachers.set(name, []);
    teachers.get(name).push(item);
  }
  for (const [subject, teachers] of groups) {
    const section = node('section', undefined, 'work-group');
    section.append(node('h3', subject));
    for (const [name, tasks] of teachers) {
      for (const item of tasks) {
        const line = node('div', undefined, 'work-line');
        line.append(node('span', name, 'teacher-name'),node('span',item.task),node('span',item.due,'due'));
        section.append(line);
      }
    }
    box.append(section);
  }
  if (!groups.size) box.append(node('p', records?'今天暂无已发布作业':'正在读取班务…','blank'));
  el('task-count').textContent = day.homework.length ? day.homework.length+' 项' : '';
  const syncNote = el('staff-sync-status');
  syncNote.textContent = homeworkFeed.status;
  syncNote.hidden = !homeworkFeed.status;
  setReaderHomework(day.homework,dateKey);
  el('homework-scroll').scrollTop = oldScroll;
}

function noticeOffset(row) {
  const edge = noticeViewport.getBoundingClientRect().left + noticeViewport.clientLeft;
  const left = noticeViewport.scrollLeft + row.getBoundingClientRect().left - edge;
  return Math.max(0, Math.min(left, noticeViewport.scrollWidth - noticeViewport.clientWidth));
}

function closestNoticeRow() {
  if (!noticeSlides.length) return;
  const left = noticeViewport.scrollLeft;
  let low = 0;
  let high = noticeSlides.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (noticeOffset(noticeSlides[middle]) < left) low = middle + 1;
    else high = middle;
  }
  const next = noticeSlides[low];
  const previous = noticeSlides[low - 1];
  return previous && left - noticeOffset(previous) < noticeOffset(next) - left ? previous : next;
}

function updateNoticeNavigation() {
  const count = noticeSlides.length;
  const index = noticePositions.get(activeNoticeRow) ?? 0;
  const focused = document.activeElement;
  if (noticeIndex) {
    noticeIndex.hidden = count <= 1;
    if (noticeIndex.hidden && noticeIndex.contains(focused)) noticeViewport.focus({ preventScroll: true });
    const button = noticeIndexEntries.get(activeNoticeRow)?.button;
    if (button !== currentNoticeIndexButton) {
      currentNoticeIndexButton?.removeAttribute('aria-current');
      currentNoticeIndexButton = button;
      button?.setAttribute('aria-current', 'true');
    }
  }
  if (!noticeNav || !noticePrevious || !noticeNext || !noticePage) return;
  noticeNav.hidden = count <= 1;
  noticePrevious.disabled = index === 0;
  noticeNext.disabled = index >= count - 1;
  const page = count ? `${index + 1} / ${count}` : '';
  if (noticePage.textContent !== page) {
    noticePage.textContent = page;
    noticePage.setAttribute('aria-label', count ? `第 ${index + 1} 条，共 ${count} 条` : '没有通知');
  }
  if ((focused === noticePrevious && noticePrevious.disabled) ||
      (focused === noticeNext && noticeNext.disabled)) noticeViewport.focus({ preventScroll: true });
}

function showNotice(row, animate = false) {
  const left = row ? noticeOffset(row) : 0;
  const smooth = Boolean(row && animate && !reducedNoticeMotion.matches && Math.abs(left - noticeViewport.scrollLeft) > 1);
  activeNoticeRow = row;
  requestedNoticeRow = smooth ? row : undefined;
  noticeViewport.scrollTo({ left, behavior: smooth ? 'smooth' : 'instant' });
  updateNoticeNavigation();
}

function syncNoticePosition() {
  if (requestedNoticeRow && Math.abs(noticeOffset(requestedNoticeRow) - noticeViewport.scrollLeft) > 1) return;
  requestedNoticeRow = undefined;
  activeNoticeRow = closestNoticeRow();
  updateNoticeNavigation();
}

function connectNoticeCarousel() {
  function move(step, source) {
    if (noticeSlides.length <= 1) return;
    const from = source?.closest('.notice-row') ?? activeNoticeRow;
    const index = noticePositions.get(from) ?? 0;
    const target = noticeSlides[Math.max(0, Math.min(index + step, noticeSlides.length - 1))];
    if (source?.matches('.notice-card')) target.querySelector('.notice-card').focus({ preventScroll: true });
    showNotice(target, true);
  }

  noticePrevious?.addEventListener('click', () => move(-1));
  noticeNext?.addEventListener('click', () => move(1));
  noticeViewport.addEventListener('keydown', event => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -noticeSlides.length, End: noticeSlides.length }[event.key];
    if (!step || noticeSlides.length <= 1 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    move(step, event.target);
  });

  let frame;
  noticeViewport.addEventListener('scroll', () => {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      syncNoticePosition();
    });
  }, { passive: true });
  noticeViewport.addEventListener('scrollend', () => {
    requestedNoticeRow = undefined;
    syncNoticePosition();
  });
  noticeViewport.addEventListener('pointerdown', () => { requestedNoticeRow = undefined; }, { passive: true });
  noticeViewport.addEventListener('wheel', () => { requestedNoticeRow = undefined; }, { passive: true });
  noticeViewport.addEventListener('focusin', event => {
    if (event.target.matches('.notice-card')) requestedNoticeRow = undefined;
  });

  let width = noticeViewport.clientWidth;
  new ResizeObserver(() => {
    if (noticeViewport.clientWidth === width) return;
    width = noticeViewport.clientWidth;
    if (activeNoticeRow) showNotice(activeNoticeRow);
  }).observe(noticeViewport);

  enableNoticeDrag(noticeViewport, 'x', '.notice-card', () => showNotice(closestNoticeRow(), true));
  if (noticeIndex) enableNoticeDrag(noticeIndex, 'y', '.notice-index-button');
}

function enableNoticeDrag(viewport, axis, handle, settle) {
  const [along, cross, scroll] = axis === 'x' ? ['clientX', 'clientY', 'scrollLeft'] : ['clientY', 'clientX', 'scrollTop'];
  let drag;
  let discardClick = false;
  viewport.addEventListener('pointerdown', event => {
    discardClick = false;
    if (event.pointerType !== 'mouse' || event.button !== 0 || !event.isPrimary || !event.target.closest(handle)) return;
    drag = { id: event.pointerId, position: event[along], cross: event[cross], offset: viewport[scroll], moved: false };
  });
  window.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const distance = event[along] - drag.position;
    if (!drag.moved) {
      const perpendicular = Math.abs(event[cross] - drag.cross);
      if (perpendicular > 7 && perpendicular > Math.abs(distance)) { drag = undefined; return; }
      if (Math.abs(distance) < 7) return;
      drag.moved = true;
      discardClick = true;
      viewport.classList.add('is-notice-dragging');
      viewport.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    viewport[scroll] = drag.offset - distance;
  });
  function finishDrag(event) {
    if (event.pointerId !== drag?.id) return;
    const moved = drag.moved;
    drag = undefined;
    if (moved) {
      settle?.();
      viewport.classList.remove('is-notice-dragging');
    }
  }
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
  viewport.addEventListener('click', event => {
    if (!discardClick || event.detail === 0) return;
    discardClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

function publishedNoticeDays() {
  const published = new Map([[dateKey, day.notices ?? []]]);
  for (const key of Object.keys(records?.days ?? {}).filter(key => key < dateKey).sort().reverse()) {
    const notices = records.days[key].notices;
    if (notices?.length) published.set(key, notices);
  }
  return published;
}

function createNoticeRow(notice, date, tone) {
  const row = node('li', undefined, 'notice-row');
  row.dataset.tone = tone;
  const card = node('button', undefined, 'notice-card');
  card.type = 'button';
  card.dataset.tone = tone;
  card.setAttribute('aria-haspopup', 'dialog');
  card.setAttribute('aria-label', notice.title);
  card.append(node('span', notice.title, 'notice-title'));
  if (notice.body) {
    const detail = node('span', notice.body, 'notice-detail');
    detail.id = `notice-detail-${++noticeDetailId}`;
    card.setAttribute('aria-describedby', detail.id);
    card.append(detail);
  }
  card.addEventListener('click', () => openNotice(notice, date, card, noticeViewport));
  row.append(card);

  const item = node('li');
  item.dataset.tone = tone;
  const button = node('button', undefined, 'notice-index-button');
  button.type = 'button';
  button.dataset.tone = tone;
  const time = node('time', undefined, 'notice-index-date');
  time.dateTime = date;
  button.append(node('span', notice.title, 'notice-index-title'), time);
  button.addEventListener('click', () => showNotice(row, true));
  item.append(button);
  noticeIndexEntries.set(row, { item, button, time });
  return row;
}

function renderNotices(resetScroll, published) {
  const previousIndex = noticePositions.get(activeNoticeRow) ?? 0;
  const occurrences = new Map();
  const nextRows = new Map();
  const focused = document.activeElement;
  const hadCardFocus = noticeList.contains(focused);
  const hadIndexFocus = noticeIndex?.contains(focused);
  for (const [date, notices] of published) {
    const dateLabel = date === dateKey ? '今天' : formatSchoolDate(date);
    for (const notice of [...notices].reverse()) {
      const identity = JSON.stringify([date, notice.title, notice.body ?? '']);
      const occurrence = (occurrences.get(identity) ?? 0) + 1;
      occurrences.set(identity, occurrence);
      const key = `${identity}:${occurrence}`;
      let row = noticeRows.get(key);
      if (!row) {
        let tone = 0;
        for (const character of key) tone = (tone * 31 + character.codePointAt(0)) % 4;
        row = createNoticeRow(notice, date, tone);
      }
      const { time } = noticeIndexEntries.get(row);
      if (time.textContent !== dateLabel) time.textContent = dateLabel;
      noticePositions.set(row, nextRows.size);
      nextRows.set(key, row);
    }
  }
  noticeRows = nextRows;
  noticeSlides = [...nextRows.values()];
  const content = noticeSlides.length ? noticeSlides : [node('li', records ? '今天暂无重要通知' : '通知暂未同步', 'blank')];
  if (content.length !== noticeList.children.length || content.some((row, index) => row !== noticeList.children[index])) {
    noticeList.replaceChildren(...content);
    noticeIndex?.replaceChildren(...noticeSlides.map(row => noticeIndexEntries.get(row).item));
    if (hadCardFocus) (noticeList.contains(focused) ? focused : noticeViewport).focus({preventScroll:true});
    if (hadIndexFocus) (noticeIndex.contains(focused) && noticeSlides.length > 1 ? focused : noticeViewport).focus({preventScroll:true});
    const retained = noticeSlides.find(item => item === activeNoticeRow);
    const index = resetScroll ? 0 : Math.min(previousIndex, noticeSlides.length - 1);
    const row = retained ?? noticeSlides[index];
    showNotice(row);
  }
}

function renderDailyBand(t) {
  const dutyWeek = el('duty-week');
  const dates = day.dutyWeek.map(key => {
    const time = node('time', formatSchoolDate(key));
    time.dateTime = key;
    return time;
  });
  dutyWeek.replaceChildren(dates[0], '–', dates[1]);

  const roster = day.dutyRoster.map(name => node('li', name, 'duty-person'));
  if (!roster.length) roster.push(node('li', records ? '本周暂无值日名单' : '值日名单暂未同步', 'blank'));
  el('duty-roster').replaceChildren(...roster);
  const dutyNote = day.duty?.trim();
  el('duty-note').textContent = dutyNote || '';
  el('duty-note').hidden = !dutyNote;
  el('duty-expand').hidden = !dutyNote && !day.dutyRoster.length;

  const uniform = uniformGroups(t.weekday, day.outfit).map(([title, text]) => {
    const row = node('li', undefined, 'uniform-summary-row');
    const period = title.match(/上午|下午|返校/)?.[0];
    if (period) row.append(node('span', period, 'uniform-period'));
    row.append(node('span', text, 'uniform-text'));
    return row;
  });
  el('uniform-rows').replaceChildren(...uniform);
}

function nextTwoLessons(t) {
  const upcoming = day.schedule.filter(row=>toMinute(row.start)>t.minutes)
    .slice(0,2).map(row=>({...row,date:t.date}));
  if (upcoming.length===2 || !records) return upcoming;
  const dates = new Set(Object.keys(records.days).filter(date=>date>t.date && records.days[date].schedule?.length));
  const start = new Date(t.date+'T12:00:00Z');
  for (const [weekday, template] of Object.entries(records.weekly)) {
    if (!template.schedule?.length) continue;
    const candidate = new Date(start);
    const offset = (Number(weekday)-(t.weekday||7)+7)%7 || 7;
    candidate.setUTCDate(candidate.getUTCDate()+offset);
    // Date-specific replacements already contribute their own courses above.
    for (let regularDays=0; regularDays<2; candidate.setUTCDate(candidate.getUTCDate()+7)) {
      const key=candidate.toISOString().slice(0,10);
      if (records.days[key]?.schedule !== undefined) continue;
      dates.add(key);
      regularDays++;
    }
  }
  for (const key of [...dates].sort()) {
    const weekday = new Date(key+'T12:00:00Z').getUTCDay()||7;
    const schedule = records.days[key]?.schedule ?? records.weekly[weekday]?.schedule ?? [];
    for(const row of [...schedule].sort((a,b)=>a.start.localeCompare(b.start))) {
      upcoming.push({...row,date:key});
      if(upcoming.length===2) return upcoming;
    }
  }
  return upcoming;
}

function renderUpcoming(t) {
  const box=el('upcoming-lessons');
  const upcoming=nextTwoLessons(t);
  box.hidden=!upcoming.length;
  box.replaceChildren();
  if (!upcoming.length) return;
  box.append(node('span','接下来','upcoming-label'));
  const tomorrow = new Date(t.date+'T12:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  const tomorrowKey=tomorrow.toISOString().slice(0,10);
  let lastDate=t.date;
  for (const [i, course] of upcoming.entries()) {
    if(i) {
      const arrow=node('span','→','upcoming-arrow');
      arrow.setAttribute('aria-hidden','true');
      box.append(arrow);
    }
    const entry=node('span',undefined,'upcoming-entry');
    const date=course.date===lastDate?'':course.date===tomorrowKey?'明天 ':course.date.slice(5).replace('-','/')+' ';
    entry.append(node('span',date+course.start,'upcoming-time'),node('strong',course.subject));
    entry.title=date+course.start+' '+course.subject;
    box.append(entry);
    lastDate=course.date;
  }
}

function renderSchedule(t) {
  const rows = day.schedule;
  const current = rows.findIndex(r=>toMinute(r.start)<=t.minutes && t.minutes<toMinute(r.end));
  const next = rows.findIndex(r=>toMinute(r.start)>t.minutes);
  let status = '';
  if (rows.length) {
    if(current>=0) status='上课中 · '+(toMinute(rows[current].end)-t.minutes)+' 分钟后下课';
    else if(next===0) status='待开课';
    else if(next<0) status='今日课程已结束';
    else status='课间 · '+(toMinute(rows[next].start)-t.minutes)+' 分钟后上课';
  }
  el('period-status').textContent=status;
  el('period-status').classList.toggle('is-active',current>=0);
  if(current>=0) {
    const total=toMinute(rows[current].end)-toMinute(rows[current].start);
    const elapsed=t.minutes-toMinute(rows[current].start);
    lessonList.style.setProperty('--lesson-progress',Math.max(0,Math.min(100,100*elapsed/total))+'%');
  }
  if(current===currentCourse && next===nextCourse) return;
  currentCourse=current;
  nextCourse=next;
  renderUpcoming(t);
  const list=el('schedule-rows'), oldScroll=lessonList.scrollTop;
  list.replaceChildren();
  for(const [index,r] of rows.entries()){
    const state=index===current?'current':index===next?'next':toMinute(r.end)<=t.minutes?'past':'future';
    const li=node('li',undefined,'lesson '+state);
    if(state==='current') li.setAttribute('aria-current','time');
    const title=node('span',r.subject,'lesson-subject'); title.title=r.subject;
    const course=node('span',undefined,'lesson-course');
    course.append(title);
    if (state==='current' || state==='next') course.append(node('span',state==='current'?'本节':'下节','marker'));
    li.append(node('span',r.start+'–'+r.end,'lesson-time'),course);
    list.append(li);
  }
  if(!rows.length) list.append(node('li',records?'今天暂无已排课程':'正在读取课表…','blank'));
  const index=current>=0?current:next>=0?next:rows.length-1;
  const phase=current>=0?'current':next>=0?'upcoming':'finished';
  const selection=[t.date,phase,rows[index]?.start].join('|');
  followSchedule(selection,list.children[index],oldScroll);
}
function lockBoard() {
  const session = activeSession;
  activeSession = null;
  teachingAttempt += 1;
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  if (!session) return;
  const button = el('unlock');
  button.querySelector('span').textContent = session.buttonText;
  for (const [attribute, value] of Object.entries(session.buttonAttributes)) {
    if (value === null) button.removeAttribute(attribute);
    else button.setAttribute(attribute, value);
  }
}

let teachingAttempt = 0;
function showTeachingEnd(until) {
  const button = el('unlock');
  const end = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(until);
  button.querySelector('span').textContent = '返回课间屏 · ' + end;
  button.setAttribute('aria-label', '返回课间屏');
  button.title = `本次网页授课至 ${end}。点击返回课间屏。`;
}
function tick(force=false) {
  const t=shanghaiTime();
  homeworkFeed.refresh(t.date);
  if(activeSession && (Date.now()>=activeSession.until || t.date!==activeSession.date)) lockBoard();
  if(!force && t.minutes===minutes && t.date===dateKey) return;
  const dateChanged=t.date!==dateKey;
  minutes=t.minutes;
  dateKey=t.date;
  el('clock').textContent=t.clock;
  el('clock').dateTime=t.date+'T'+t.clock+':00+08:00';
  el('date').textContent=t.year+'年'+t.month+'月'+t.day+'日 · 星期'+'日一二三四五六'[t.weekday];
  el('season').textContent=['冬季','春季','夏季','秋季'][Math.floor(t.month%12/3)];
  if(force || dateChanged) {
    applyDay(t);
    renderAssignments();
    const publishedNotices = publishedNoticeDays();
    renderNotices(dateChanged, publishedNotices);
    renderDailyBand(t);
    updateOpenPanel(day, dateKey, weekOutfit, publishedNotices);
    el('sample').textContent=records?.sample?'示例班务':'';
  }
  renderSchedule(t);
  if (activeSession?.scheduled) {
    const updated=day.schedule.find(r=>r.start===activeSession.start);
    if(!updated || toMinute(updated.end)<=t.minutes) lockBoard();
    else {
      const updatedEnd = Date.parse(dateKey+'T'+updated.end+':00+08:00');
      if (updatedEnd < activeSession.until) {
        activeSession.until = updatedEnd;
        showTeachingEnd(updatedEnd);
      }
    }
  }
}
let pendingUpdate = false;
document.addEventListener('lixing:update:classroom', () => {
  if (loading) pendingUpdate = true;
  else refresh();
});
async function refresh() {
  if(loading)return;
  loading=true;
  try{
    const response=await fetch(new URL('./data/classroom.json', import.meta.url),{cache:'no-cache',headers:revision?{'If-None-Match':revision}:{},signal:AbortSignal.timeout(9000)});
    if(response.status!==304) {
      if(!response.ok) throw new Error('classroom');
      const data=await response.json();
      if(!data || !data.weekly || !data.days) throw new Error('classroom');
      records=data;
      revision=response.headers.get('ETag')||'';
      try{localStorage.setItem(cacheKey,JSON.stringify(data));}catch{}
      tick(true);
    }
    el('data-status').textContent='';
  }catch{
    el('data-status').textContent=records?'离线 · 正在显示上次同步的班务':'班务暂未连接，正在重试';
  } finally {
    loading = false;
    if (pendingUpdate) {
      pendingUpdate = false;
      refresh();
    }
  }
}
try {
  const data=JSON.parse(localStorage.getItem(cacheKey));
  if(data?.weekly && data?.days) records=data;
}catch{}
connectNoticeCarousel();
tick(true);
refresh();
setInterval(tick,1000);
setInterval(refresh,12000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick(true);refresh();}});
window.addEventListener('online',refresh);
document.querySelectorAll('[data-panel]').forEach(button=>button.addEventListener('click',()=>{
  openPanel(button.dataset.panel,day,dateKey,button,weekOutfit);
}));
const fullscreen=el('fullscreen');
if(!document.fullscreenEnabled) fullscreen.hidden=true;
fullscreen.addEventListener('click',async()=>{
  try { if(document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
  catch { el('data-status').textContent='当前浏览器窗口不支持全屏显示'; }
});
document.addEventListener('fullscreenchange',()=>{
  const label=document.fullscreenElement?'退出全屏':'全屏显示';fullscreen.setAttribute('aria-label',label);fullscreen.title=label;
});
el('unlock').addEventListener('click',()=>{
  if(activeSession){lockBoard();return;}
  const attempt = ++teachingAttempt;
  window.LixingTeacher.open(el('teacher-dialog'),{onUnlock:()=>{
    if (attempt !== teachingAttempt) return;
    teachingAttempt += 1;
    const t=shanghaiTime(), course=day.schedule.find(r=>toMinute(r.start)-5<=t.minutes && t.minutes<toMinute(r.end));
    const until=course?Date.parse(t.date+'T'+course.end+':00+08:00'):Date.now()+10*60000;
    const button = el('unlock');
    activeSession = {
      date: t.date, until, scheduled: Boolean(course), start: course?.start,
      buttonText: button.querySelector('span').textContent,
      buttonAttributes: { title: button.getAttribute('title'), 'aria-label': button.getAttribute('aria-label') },
    };
    showTeachingEnd(until);
  }});
});

function checkBreakScreenShortcut() {
  if (window.LixingTeacher?.supportsWebTeaching && new URLSearchParams(window.location.search).get('mode') === 'lock') {
    lockBoard();
  }
}

function connectBreakDialogActions() {
  const modals = [[el('info-dialog'), 'info-close'], [el('homework-reader'), 'reader-close']];
  for (const [dialog, closeClass] of modals) {
    const button = node('button', '返回课间屏', closeClass);
    button.type = 'button';
    button.dataset.breakReturn = '';
    button.addEventListener('click', lockBoard);
    const update = () => {
      if (!activeSession || !dialog.open) {
        button.remove();
        return;
      }
      const close = dialog.querySelector(`.${closeClass}:not([data-break-return])`);
      if (close && button.nextElementSibling !== close) close.before(button);
    };
    // Information panels replace their header when the classroom data is refreshed.
    new MutationObserver(update).observe(dialog, { childList: true, attributes: true, attributeFilter: ['open'] });
  }
}

if (window.LixingTeacher?.supportsWebTeaching) {
  el('unlock').title = '扫码开启本网页的授课状态';
  connectBreakDialogActions();
}
checkBreakScreenShortcut();
window.addEventListener('popstate', checkBreakScreenShortcut);
window.addEventListener('pagehide', () => {
  if (window.LixingTeacher?.supportsWebTeaching) lockBoard();
});
