const panelTitles = {
  duty: "值日安排",
  uniform: "每日服装",
  story: "了解砺行班",
};

const formalUniform = "白衬衫配领带、灰色 V 领针织衫、深色西装外套、深色长裤。";
const darkUniform = "深色校服外套、白色绿领长袖上衣、深色校裤。";
const lightUniform = "深色校服外套、白色绿领长袖上衣、浅灰校裤。";
const personalLayer = "可换穿自己的灰色或深色长袖内搭。请勿穿带帽卫衣、带帽衫等。";

const uniforms = [
  [["周日返校", formalUniform]],
  [
    ["周一上午", formalUniform],
    ["周一下午", darkUniform, "校服图另列深色短款校服外套。"],
  ],
  [["周二", darkUniform, personalLayer]],
  [["周三", lightUniform]],
  [["周四", darkUniform, personalLayer]],
  [["周五", lightUniform]],
  [["周六", "班级校服示例图未指定周六服装。"]],
];

const shortDate = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", timeZone: "UTC" });

export function formatSchoolDate(dateKey) {
  return shortDate.format(new Date(`${dateKey}T12:00:00Z`));
}

export function uniformGroups(weekday, overrideText) {
  const override = overrideText?.trim();
  return override ? [["当天服装", override]] : uniforms[weekday];
}

const story = [
  "“砺行”二字，承接学校年度主题坚韧。砺，是磨砺淬炼，代表向内锻造意志；行，是笃行奋进，代表向外奔赴远方。",
  "砺以明志，是坚守坚韧的内核。成长路上难免遭遇困境：解不出的难题、尚未掌握的新知、一次次试错受挫，都是磨砺我们的契机。以挫折淬炼心志，以坚持沉淀力量，Resilient（坚韧）与Persistent（笃行）是我们立足的根基，不惧失败，百折不挠。",
  "行向无界，是拓展成长的格局。拥有坚韧的底气，方能打破固有认知的束缚。秉持班训 Think Beyond Borders, Rise Beyond Limits，保持Open‑minded（开放思辨）的眼界，怀抱Aspiring（心怀远志）的追求，跳出思维的围墙，敢于探索更辽阔的世界。",
  "坚韧不是原地咬牙苦守，而是带着磨砺所得的力量勇敢向前。",
  "学校赋予我们“坚韧”的成长底色，砺行班将坚韧化作脚下步履：于磨砺中守本心，于探索中赴远方，思想跨越边界，成长突破局限。",
];

let returnFocus, returnFallback, selectedNotice;
const initializedDialogs = new WeakSet();

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content) node.textContent = content;
  return node;
}

function setupDialog(dialog) {
  initializedDialogs.add(dialog);
  dialog.setAttribute("aria-labelledby", "classroom-panel-title");
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    const target = returnFocus?.isConnected && !returnFocus.hidden ? returnFocus : returnFallback;
    target?.focus({ preventScroll: true });
  });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;

    const bounds = dialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom
    ) {
      dialog.close();
    }
  });
}

function uniformContent(content, daily, dateKey, weekOutfit) {
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  const picker = element("div", "info-weekdays");
  picker.setAttribute("role", "group");
  picker.setAttribute("aria-label", "查看一周服装");
  const details = element("div", "info-uniform");
  details.setAttribute("aria-live", "polite");
  const buttons = new Map();

  const showDay = weekday => {
    for (const [index, button] of buttons) {
      button.setAttribute("aria-pressed", String(index === weekday));
    }

    const groups = uniformGroups(weekday, weekday === day ? daily.outfit : weekOutfit?.(weekday));
    details.replaceChildren();
    for (const [title, description, note] of groups) {
      const section = element("section", "info-uniform-group");
      section.append(element("h3", "", title), element("p", "", description));
      if (note) section.append(element("p", "info-note", note));
      details.append(section);
    }
  };

  for (const weekday of [1, 2, 3, 4, 5, 6, 0]) {
    const name = `周${"日一二三四五六"[weekday]}`;
    const button = element("button", "info-weekday", name);
    button.type = "button";
    button.dataset.weekday = String(weekday);
    button.addEventListener("click", () => showDay(weekday));
    buttons.set(weekday, button);
    picker.append(button);
  }

  content.append(picker, details);
  showDay(Number.isNaN(day) ? 1 : day);
}

function storyContent(content) {
  const motto = element("div", "info-motto");
  const english = element("p", "info-motto-en", "Think Beyond Borders, Rise Beyond Limits.");
  const spirit = element("p", "info-spirit", "Resilient · Persistent · Open‑minded · Aspiring");
  english.lang = "en";
  spirit.lang = "en";
  motto.append(element("p", "info-motto-zh", "砺以明志，行向无界"), english, spirit);
  content.append(motto);
  for (const paragraph of story) {
    content.append(element("p", "info-story-paragraph", paragraph));
  }
}

const renderContent = {
  duty(content, daily) {
    if (daily.dutyWeek) {
      const range = daily.dutyWeek.map(formatSchoolDate).join("–");
      content.append(element("p", "info-note", range));
    }
    const roster = daily.dutyRoster ?? [];
    if (roster.length) {
      const list = element("ul", "info-duty-roster");
      for (const name of roster) list.append(element("li", "", name));
      content.append(list);
    } else {
      content.append(element("p", "info-empty", "本周暂无值日名单。"));
    }
    const duty = daily.duty?.trim();
    if (duty) content.append(element("h3", "", "今日补充"), element("p", "info-duty", duty));
  },
  notice(content, daily) {
    content.append(element("p", "info-notice-body", daily.notice.body || "这条通知仅有标题。"));
  },
  uniform: uniformContent,
  story: storyContent,
};

export function updateOpenPanel(daily, dateKey, weekOutfit, publishedNotices) {
  const dialog = document.querySelector("#info-dialog");
  if (!dialog?.open || dialog.dataset.kind === "story") return;
  if (dialog.dataset.kind === "notice") {
    const noticeDate = dialog.dataset.date;
    const notices = publishedNotices ? publishedNotices.get(noticeDate) : noticeDate === dateKey ? daily.notices : undefined;
    const stillPublished = (notices ?? []).some(notice =>
      notice.title === selectedNotice.title && (notice.body ?? "") === selectedNotice.body);
    if (!stillPublished) dialog.close();
    return;
  }
  const position = dialog.scrollTop;
  const selected = dialog.dataset.date === dateKey && dialog.querySelector('[data-weekday][aria-pressed=true]')?.dataset.weekday;
  const focusWeekday = document.activeElement?.dataset.weekday;
  openPanel(dialog.dataset.kind, daily, dateKey, returnFocus, weekOutfit);
  if (selected) dialog.querySelector(`[data-weekday="${selected}"]`)?.click();
  if (focusWeekday) dialog.querySelector(`[data-weekday="${focusWeekday}"]`)?.focus({preventScroll:true});
  dialog.scrollTop = position;
}

export function openNotice(notice, dateKey, opener, fallback) {
  const snapshot = { title: notice.title, body: notice.body ?? "" };
  openPanel("notice", { notice: snapshot }, dateKey, opener, undefined, fallback);
}

export function openPanel(kind, daily = {}, dateKey = "", opener = document.activeElement, weekOutfit, fallback) {
  const dialog = document.querySelector("#info-dialog");
  if (!dialog || !Object.hasOwn(renderContent, kind)) return;
  if (!initializedDialogs.has(dialog)) setupDialog(dialog);
  returnFocus = opener;
  returnFallback = fallback;
  selectedNotice = daily.notice;

  const header = element("header", "info-header");
  const title = element("h2", "", kind === "notice" ? selectedNotice.title : panelTitles[kind]);
  title.id = "classroom-panel-title";
  const heading = element("div", "info-heading");
  heading.append(title);
  if ((kind === "duty" || kind === "notice") && dateKey) {
    const date = new Date(`${dateKey}T12:00:00Z`);
    if (!Number.isNaN(date.getTime())) {
      const text = new Intl.DateTimeFormat("zh-CN", {
        month: "long",
        day: "numeric",
        weekday: "long",
        timeZone: "UTC",
      }).format(date);
      const dateLabel = element("time", "info-date", text);
      dateLabel.dateTime = dateKey;
      heading.append(dateLabel);
    }
  }
  const close = element("button", "info-close", "收起");
  close.type = "button";
  close.autofocus = true;
  close.addEventListener("click", () => dialog.close());
  header.append(heading, close);

  const content = element("div", "info-content");
  renderContent[kind](content, daily, dateKey, weekOutfit);
  dialog.dataset.kind = kind;
  dialog.dataset.date = dateKey;
  dialog.replaceChildren(header, content);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  close.focus({ preventScroll: true });
}
