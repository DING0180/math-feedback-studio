import {
  boardLabels, boardShares, createDefaultLayout, noticesWidthBounds, scheduleWidthBounds, validateLayout,
} from "./layout-config.mjs";

const form = document.querySelector("#layout-editor");
const controls = document.querySelector("#layout-controls");
const diagram = document.querySelector("#layout-board-diagram");
const boardOrder = document.querySelector("#layout-board-order");
const ranges = [
  [document.querySelector("#layout-width"), "schedule", scheduleWidthBounds],
  [document.querySelector("#layout-notices-width"), "notices", noticesWidthBounds],
];
const widthValues = [...form.querySelectorAll("output[data-layout-share]")];
const preview = document.querySelector("#layout-iframe");
const matte = document.querySelector("#layout-matte");
const viewport = document.querySelector("#layout-viewport");
const wide = document.querySelector("#layout-wide");
const narrow = document.querySelector("#layout-narrow");
const previewStatus = document.querySelector("#layout-preview-status");
const previewScroll = document.querySelector("#layout-preview-scroll");
const previewUp = document.querySelector("#layout-preview-scroll-up");
const previewDown = document.querySelector("#layout-preview-scroll-down");
const status = document.querySelector("#layout-status");
const reset = document.querySelector("#layout-reset");
const retry = document.querySelector("#layout-retry");
const publish = document.querySelector("#layout-publish");
const conflictPanel = document.querySelector("#layout-conflict");
const useLatest = document.querySelector("#layout-use-latest");
const keepDraft = document.querySelector("#layout-keep-draft");
const account = document.querySelector("#layout-account");
const logout = document.querySelector("#layout-logout");
const editorHeaders = { "Content-Type": "application/json", "X-Classroom-Editor": "1" };

let published = null;
let draft = createDefaultLayout();
let conflict = null;
let busy = false;
let previewReady = false;
let canNavigate = false;

const sameLayout = (first, second) => JSON.stringify(first) === JSON.stringify(second);
const hasEdits = () => !!published && !sameLayout(draft, published.layout);

function versionFrom(data) {
  if (!Number.isSafeInteger(data?.revision) || data.revision < 0) throw new Error("服务器返回的排版版本无效。");
  return { revision: data.revision, layout: validateLayout(data.layout) };
}

function setStatus(message, isError = false) {
  status.textContent = message;
  status.dataset.error = String(isError);
}

function showActions() {
  controls.disabled = !published || busy;
  reset.disabled = !published || busy || sameLayout(draft, createDefaultLayout());
  publish.disabled = busy || !hasEdits() || !!conflict;
  publish.textContent = busy && published ? "正在发布…" : "发布排版";
  conflictPanel.hidden = !conflict;
}

function applyDraft() {
  const shares = boardShares(draft);
  for (const [index, id] of draft.order.entries()) {
    const section = diagram.querySelector(`[data-board="${id}"]`);
    if (diagram.children[index] !== section) diagram.insertBefore(section, diagram.children[index]);
  }
  diagram.style.gridTemplateColumns = draft.order.map(id => `${shares[id]}fr`).join(" ");
  for (const [range, id] of ranges) {
    range.value = String(shares[id]);
    range.setAttribute("aria-valuetext", `${shares[id]}%`);
  }
  for (const value of widthValues) value.textContent = `${shares[value.dataset.layoutShare]}%`;
  for (const option of form.querySelectorAll(".layout-segments input")) {
    option.checked = draft[option.name] === option.value;
  }
  showActions();
  sendDraft();
}

function updateDraft(message = "有未发布的调整。") {
  applyDraft();
  if (!conflict) setStatus(hasEdits() ? message : "当前没有未发布的调整。");
}

function moveButton(name, index, count, direction, move) {
  const button = document.createElement("button");
  const label = direction === -1 ? "左移" : "右移";
  button.type = "button";
  button.textContent = label;
  button.dataset.move = String(direction);
  button.setAttribute("aria-label", `${name}${label}`);
  button.disabled = index + direction < 0 || index + direction >= count;
  button.addEventListener("click", () => move(index + direction, direction));
  return button;
}

function renderBoardOrder(focusId, direction) {
  const rows = draft.order.map((id, index) => {
    const row = document.createElement("li");
    row.dataset.id = id;
    const label = document.createElement("span");
    label.textContent = boardLabels[id];
    const move = (to, delta) => {
      [draft.order[index], draft.order[to]] = [draft.order[to], draft.order[index]];
      renderBoardOrder(id, delta);
      updateDraft();
    };
    row.append(label, ...[-1, 1].map(delta => moveButton(boardLabels[id], index, draft.order.length, delta, move)));
    return row;
  });
  boardOrder.replaceChildren(...rows);
  if (focusId) {
    const row = rows.find(item => item.dataset.id === focusId);
    const next = row.querySelector(`button[data-move="${direction}"]:enabled`) || row.querySelector("button:enabled");
    next?.focus();
  }
}

function sendDraft() {
  if (!previewReady || !preview.contentWindow) return;
  preview.contentWindow.postMessage({
    type: "lixing:layout-preview",
    layout: validateLayout(draft),
  }, window.location.origin);
}

window.addEventListener("message", event => {
  if (event.origin !== window.location.origin || event.source !== preview.contentWindow
    || event.data?.type !== "lixing:layout-preview-ready") return;
  previewReady = true;
  previewStatus.textContent = "预览会随设置更新，发布后同步到教室大屏。";
  sendDraft();
});

function resizePreview() {
  const canvasWidth = matte.dataset.mode === "wide" ? 1440 : 390;
  viewport.style.setProperty("--frame-scale", String(viewport.getBoundingClientRect().width / canvasWidth));
}

function setPreviewSize(mode) {
  matte.dataset.mode = mode;
  wide.setAttribute("aria-pressed", String(mode === "wide"));
  narrow.setAttribute("aria-pressed", String(mode === "narrow"));
  previewScroll.hidden = mode !== "narrow";
  if (previewReady) preview.contentWindow.scrollTo(0, 0);
  resizePreview();
}

new ResizeObserver(resizePreview).observe(viewport);
preview.addEventListener("load", sendDraft);
preview.src = "/math-feedback-studio/lixing-classroom/?layout-preview=1";
window.setTimeout(() => {
  if (!previewReady) previewStatus.textContent = "大屏预览暂不可用，刷新页面可重试。";
}, 8000);

wide.addEventListener("click", () => setPreviewSize("wide"));
narrow.addEventListener("click", () => setPreviewSize("narrow"));
previewUp.addEventListener("click", () => {
  if (previewReady) preview.contentWindow.scrollBy(0, -460);
});
previewDown.addEventListener("click", () => {
  if (previewReady) preview.contentWindow.scrollBy(0, 460);
});

for (const [range, , bounds] of ranges) {
  range.min = String(bounds.min);
  range.max = String(bounds.max);
  range.addEventListener("input", () => {
    draft[range.name] = Number(range.value);
    updateDraft();
  });
}

form.addEventListener("change", event => {
  const option = event.target;
  if (!option.matches(".layout-segments input")) return;
  draft[option.name] = option.value;
  updateDraft();
});

reset.addEventListener("click", () => {
  draft = createDefaultLayout();
  renderBoardOrder();
  updateDraft("已恢复默认排版，等待发布。");
});

async function loadLayout() {
  busy = true;
  retry.hidden = true;
  showActions();
  setStatus("正在载入已发布的排版…");
  try {
    const response = await fetch("/api/layout", { cache: "no-cache" });
    if (!response.ok) throw new Error("暂时无法载入主页排版，请重试。");
    published = versionFrom(await response.json());
    draft = structuredClone(published.layout);
    renderBoardOrder();
    setStatus(published.revision ? "当前排版已发布。" : "当前使用默认排版。");
  } catch (error) {
    retry.hidden = false;
    setStatus(error instanceof TypeError ? "暂时无法载入主页排版，请重试。" : error.message, true);
  } finally {
    busy = false;
    applyDraft();
  }
}

async function publishDraft(event) {
  event.preventDefault();
  if (busy || conflict || !hasEdits()) return;

  busy = true;
  showActions();
  setStatus("正在发布排版…");
  try {
    const response = await fetch("/api/layout", {
      method: "PUT",
      headers: editorHeaders,
      body: JSON.stringify({ revision: published.revision, layout: draft }),
    });
    const data = await response.json().catch(() => null);
    if (response.status === 409) {
      conflict = versionFrom(data);
      setStatus("暂未发布。请选择如何处理当前草稿。", true);
      showActions();
      keepDraft.focus();
      return;
    }
    if (response.status === 401) throw new Error("登录已失效，请在新标签页重新登录管理员后台后重试。");
    if (!response.ok) throw new Error(data?.error || "排版发布失败，请重试。");
    published = versionFrom(data);
    draft = structuredClone(published.layout);
    renderBoardOrder();
    setStatus("排版已发布。");
  } catch (error) {
    setStatus(error instanceof TypeError ? "排版发布失败，请检查网络后重试。" : error.message, true);
  } finally {
    busy = false;
    applyDraft();
  }
}

function resolveConflict(keepCurrent) {
  published = conflict;
  conflict = null;
  if (!keepCurrent) {
    draft = structuredClone(published.layout);
    renderBoardOrder();
  }
  updateDraft(keepCurrent ? "草稿已保留，可以重新发布。" : "已载入最新发布版本。");
  if (publish.disabled) boardOrder.querySelector("button:enabled")?.focus();
  else publish.focus();
}

useLatest.addEventListener("click", () => resolveConflict(false));
keepDraft.addEventListener("click", () => resolveConflict(true));
retry.addEventListener("click", loadLayout);
form.addEventListener("submit", publishDraft);

fetch("/api/manage/session").then(async response => {
  if (response.ok) account.textContent = (await response.json()).username;
}).catch(() => {});

logout.addEventListener("click", async () => {
  logout.disabled = true;
  try {
    const response = await fetch("/api/manage/logout", {
      method: "POST",
      headers: editorHeaders,
    });
    if (!response.ok) throw new Error();
    canNavigate = true;
    window.location.assign(window.ClassroomPagesAdmin.loginURL('content'));
  } catch {
    setStatus("暂时无法退出登录，请重试。", true);
    logout.disabled = false;
  }
});

window.addEventListener("beforeunload", event => {
  if (!canNavigate && hasEdits()) {
    event.preventDefault();
    event.returnValue = true;
  }
});

renderBoardOrder();
loadLayout();
