export const scheduleWidthBounds = Object.freeze({ min: 25, max: 36 });
export const noticesWidthBounds = Object.freeze({ min: 23, max: 33 });
export const boardLabels = Object.freeze({
  schedule: "课表",
  homework: "作业",
  notices: "重要通知",
});
const defaultNoticesWidth = 28;
const legacyBoardIds = Object.freeze(["schedule", "homework"]);

export function createDefaultLayout() {
  return {
    order: Object.keys(boardLabels),
    scheduleWidth: 30,
    noticesWidth: defaultNoticesWidth,
    density: "comfortable",
    mottoSize: "normal",
    frost: "balanced",
  };
}

export function boardShares(layout) {
  return {
    schedule: layout.scheduleWidth,
    homework: 100 - layout.scheduleWidth - layout.noticesWidth,
    notices: layout.noticesWidth,
  };
}

function fail(message) {
  throw new TypeError(message);
}

function isPermutation(source, ids) {
  return Array.isArray(source) && source.length === ids.length && ids.every(id => source.includes(id));
}

function validWidth(width, { min, max }) {
  return Number.isInteger(width) && width >= min && width <= max;
}

export function validateLayout(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) fail("排版格式不正确。");

  const { order, scheduleWidth, noticesWidth, density, mottoSize, frost } = source;
  if (!isPermutation(order, Object.keys(boardLabels))) {
    fail("课表、作业和重要通知都必须显示，并且各出现一次。");
  }
  if (!validWidth(scheduleWidth, scheduleWidthBounds)) fail("请选择有效的课表宽度。");
  if (!validWidth(noticesWidth, noticesWidthBounds)) fail("请选择有效的通知宽度。");
  if (!["compact", "comfortable"].includes(density)) fail("请选择有效的内容间距。");
  if (!["small", "normal", "large"].includes(mottoSize)) fail("请选择有效的班训大小。");
  if (!["light", "balanced", "strong"].includes(frost)) fail("请选择有效的面板透明度。");

  return {
    order: [...order],
    scheduleWidth,
    noticesWidth,
    density,
    mottoSize,
    frost,
  };
}

export function migrateLayout(source) {
  if (!isPermutation(source?.order, legacyBoardIds) || Object.hasOwn(source, "noticesWidth")) {
    return validateLayout(source);
  }
  if (!validWidth(source.scheduleWidth, { min: 40, max: 65 })) {
    fail("无法读取旧版排版设置。");
  }

  const previousWidth = source.scheduleWidth;
  const scheduleWidth = previousWidth <= 55
    ? 25 + Math.round((previousWidth - 40) * 5 / 15)
    : 30 + Math.round((previousWidth - 55) * 6 / 10);
  return validateLayout({
    ...source,
    order: [...source.order, "notices"],
    scheduleWidth,
    noticesWidth: defaultNoticesWidth,
  });
}
