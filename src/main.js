import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import telemetrySeed from "../telemetry.json";

const stats = [
  {
    id: "tactics",
    label: "Tactics",
    shortLabel: "TACT",
    current: 0,
    target: 10,
    dailyActivity: 0,
    source: "ChessTempo",
    rawLabel: "Rating",
    raw: "2100",
    goal: "2200",
    trend14d: Array(14).fill(0),
  },
  {
    id: "analytics",
    label: "Analytics",
    shortLabel: "ALYT",
    current: 0,
    target: 10,
    dailyActivity: 0,
    source: "LeetCode",
    rawLabel: "Solved 7d",
    raw: "0",
    goal: "NOT SET",
    trend14d: Array(14).fill(0),
  },
  {
    id: "physique",
    label: "Physique",
    shortLabel: "PHYQ",
    current: 0,
    target: 10,
    dailyActivity: 0,
    source: "Manual + Apple Health",
    rawLabel: "7d sessions",
    raw: "0",
    goal: "4 CARDIO / 2 STRENGTH",
    trend14d: Array(14).fill(0),
  },
  {
    id: "discipline",
    label: "Discipline",
    shortLabel: "DISC",
    current: 0,
    target: 10,
    dailyActivity: 0,
    source: "Apple Health (Sleep)",
    rawLabel: "7d sleep avg",
    raw: "0.0h",
    goal: "8.0h",
    trend14d: Array(14).fill(0),
  },
  {
    id: "linguistics",
    label: "Linguistics",
    shortLabel: "LGST",
    current: 0,
    target: 10,
    dailyActivity: 0,
    source: "Duolingo",
    rawLabel: "Streak",
    raw: "0 days",
    goal: "NOT SET",
    trend14d: Array(14).fill(0),
  },
  {
    id: "cognition",
    label: "Cognition",
    shortLabel: "READ",
    current: 0,
    target: 10,
    dailyActivity: 0,
    source: "Paper Books",
    rawLabel: "Active days",
    raw: "0 / 7",
    goal: "1 DAILY LOG",
    trend14d: Array(14).fill(0),
  },
];

const byId = (id) => document.getElementById(id);
const widget = document.querySelector(".widget");
const radar = byId("radar");
const chart = byId("chart");
const axes = byId("axes");
const detail = byId("detail");
const compactToggle = byId("compact-toggle");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const isNative = Boolean(window.__TAURI_INTERNALS__);
const isWindows = navigator.userAgent.includes("Windows");
const axisStep = (2 * Math.PI) / stats.length;
const widestAxis = Math.max(
  ...stats.map((_, index) => Math.abs(Math.sin(index * axisStep))),
);
const closeDelay = 220;
const displayed = stats.map(({ current }) => current);
const emptyView = {
  telemetry: telemetrySeed,
  scores: Object.fromEntries(stats.map((stat) => [stat.id, 0])),
};
let telemetryView = emptyView;
let hasTelemetry = false;

let geometry;
let active = -1;
let pinned = -1;
let keyboardAxis = 0;
let closeTimer;
let springFrame;
let visible = false;
let visibilityCheck = 0;
let drag;
let suppressClick = false;
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

function point(index, radius) {
  const angle = index * axisStep - Math.PI / 2;
  return {
    x: geometry.x + Math.cos(angle) * radius,
    y: geometry.y + Math.sin(angle) * radius,
  };
}

function pointsFor(values) {
  return values
    .map((value, index) => {
      const { x, y } = point(index, (geometry.radius * value) / 100);
      return x + "," + y;
    })
    .join(" ");
}

function renderCurrent() {
  const points = pointsFor(displayed.map((score) => score * 10));
  for (const id of [
    "current-shape",
    "current-edge",
    "current-halo",
    "spring-sweep",
  ]) {
    byId(id).setAttribute("points", points);
  }
  for (const [index, value] of displayed.entries()) {
    const { x, y } = point(index, (geometry.radius * value) / 10);
    const ringEdge = point(index, geometry.rim - 19);
    for (const id of ["vertex-", "grain-"]) {
      const node = byId(id + index);
      node.setAttribute("cx", x);
      node.setAttribute("cy", y);
    }
    const leader = byId("leader-" + index);
    leader.setAttribute("x1", x);
    leader.setAttribute("y1", y);
    leader.setAttribute("x2", ringEdge.x);
    leader.setAttribute("y2", ringEdge.y);
  }
}

function renderTargets() {
  const points = pointsFor(stats.map(({ target }) => target * 10));
  byId("target-shape").setAttribute("points", points);
  byId("target-halo").setAttribute("points", points);
  for (const [index, stat] of stats.entries()) {
    const node = byId("target-" + index);
    const { x, y } = point(index, (geometry.radius * stat.target) / 10);
    const angle = (index * 360) / stats.length;
    node.setAttribute("transform", `translate(${x} ${y}) rotate(${angle})`);
    node.setAttribute("aria-valuenow", stat.target.toFixed(1));
  }
}

function updateScores() {
  for (const [index, stat] of stats.entries()) {
    const axis = byId("axis-" + index);
    if (!axis) continue;
    axis.style.setProperty("--activity", stat.dailyActivity);
    axis.classList.toggle("has-activity", stat.dailyActivity > 0);
    axis.setAttribute(
      "aria-label",
      stat.label +
        ", score " +
        stat.current.toFixed(1) +
        " out of 10, goal " +
        stat.goal +
        ", daily activity " +
        stat.dailyActivity +
        " percent",
    );
  }
}

function updateDisplayedScores() {
  for (const [index, value] of displayed.entries()) {
    const score = value.toFixed(1);
    const rimValue = byId("axis-" + index).querySelector(".rim-value");
    if (rimValue.textContent !== score) rimValue.textContent = score;
    if (active === index && byId("detail-current").textContent !== score)
      byId("detail-current").textContent = score;
  }
}

function buildChart() {
  const { clientWidth: width, clientHeight: height } = radar;
  if (
    !width ||
    !height ||
    (width === geometry?.width && height === geometry?.height)
  )
    return;
  const focusId = radar.contains(document.activeElement)
    ? document.activeElement.id
    : "";
  const x = width / 2;
  const y = height / 2;
  const ringGap = 26;
  const horizontalLimit = (x - 34) / widestAxis;
  const verticalLimit = y - 40;
  const rim = Math.max(24 + ringGap, Math.min(horizontalLimit, verticalLimit));
  const radius = rim - ringGap;
  geometry = { width, height, x, y, radius, rim };
  chart.setAttribute("viewBox", "0 0 " + width + " " + height);
  chart.innerHTML = `<defs>
    <linearGradient id="current-fill" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop class="fill-stop fill-stop-a" offset="0%" /><stop class="fill-stop fill-stop-b" offset="52%" /><stop class="fill-stop fill-stop-c" offset="100%" />
    </linearGradient>
    <linearGradient id="sweep-fill"><stop stop-color="#5ad7ff" stop-opacity="0" /><stop offset="45%" stop-color="#c7f8ff" /><stop offset="100%" stop-color="#5ad7ff" stop-opacity="0" /></linearGradient>
    <linearGradient id="activity-gradient" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop class="activity-stop activity-stop-a" /><stop class="activity-stop activity-stop-b" offset="50%" /><stop class="activity-stop activity-stop-c" offset="100%" />
    </linearGradient>
    <radialGradient id="wedge-glow" cx="${geometry.x}" cy="${geometry.y}" r="${geometry.rim + 12}" gradientUnits="userSpaceOnUse">
      <stop stop-color="#5ad7ff" stop-opacity="0" /><stop offset="100%" stop-color="#5ad7ff" stop-opacity=".18" />
    </radialGradient>
    <pattern id="rust-grain" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".55" fill="#ffb340" /><circle cx="4" cy="3" r=".45" fill="#f27649" /></pattern>
  </defs>
  <path id="active-wedge" class="active-wedge" fill="url(#wedge-glow)" />
  ${[25, 50, 75, 100].map((value, index) => `<polygon class="grid-ring${value === 100 ? " grid-rim" : ""}" style="animation-delay:${index * -3.5}s" points="${pointsFor(stats.map(() => value))}" />`).join("")}
  ${stats
    .map((_, index) => {
      const { x, y } = point(index, radius);
      return `<line class="axis-spoke" x1="${geometry.x}" y1="${geometry.y}" x2="${x}" y2="${y}" />`;
    })
    .join("")}
  <polygon id="target-halo" class="target-halo" aria-hidden="true" />
  <polygon id="target-shape" class="target-shape" />
  <polygon id="current-shape" class="current-shape" />
  <polygon id="current-halo" class="current-edge-halo" />
  <polygon id="current-edge" class="current-edge" />
  <polygon id="spring-sweep" class="spring-sweep" pathLength="1000" />
  ${stats
    .map(
      (
        stat,
        index,
      ) => `<circle id="grain-${index}" class="rust-grain ${stat.rusting ? "is-rusting" : ""}" r="11" />
    <circle id="vertex-${index}" class="vertex ${stat.rusting ? "vertex-rusting" : ""}" r="3.1" style="animation-delay:${index * -1.4}s" />
    <line id="leader-${index}" class="leader" />
    <g id="target-${index}" class="target-handle" data-index="${index}" role="slider" tabindex="0" aria-label="${stat.label} goal score" aria-valuemin="0" aria-valuemax="10">
      <rect class="target-hit" x="-14" y="-14" width="28" height="28" rx="6" />
      <path class="target-mark" d="M-8 3 0 -2 8 3" />
    </g>`,
    )
    .join("")}`;

  axes.innerHTML = stats
    .map((stat, index) => {
      const { x, y } = point(index, geometry.rim);
      return `<button id="axis-${index}" class="rim-axis${y < geometry.y ? " upper" : ""}" type="button" data-index="${index}" tabindex="${index === keyboardAxis ? 0 : -1}" aria-controls="detail" aria-expanded="false" aria-pressed="false" style="left:${x}px;top:${y}px;--ring-enter:${index * 65}ms;--ring-stagger:${index * (15 / stats.length)}s">
      <svg class="rim-ring" viewBox="0 0 34 34" aria-hidden="true">
        <circle class="ring-track" cx="17" cy="17" r="14" />
        <circle class="ring-progress" cx="17" cy="17" r="14" pathLength="100" stroke="url(#activity-gradient)" transform="rotate(-90 17 17)" />
      </svg>
      <span class="ring-flow" aria-hidden="true"></span>
      <span class="rim-value" aria-hidden="true"></span>
      <span class="rim-label" aria-hidden="true">${stat.shortLabel}</span>
    </button>`;
    })
    .join("");

  renderTargets();
  renderCurrent();
  updateScores();
  updateDisplayedScores();
  showAxis(active);
  if (focusId && focusId !== "radar")
    byId(focusId)?.focus({ preventScroll: true });
}

function positionDetail(index) {
  const node = point(index, geometry.radius);
  const horizontal = Math.sin(index * axisStep);
  const vertical = -Math.cos(index * axisStep);
  const side = Math.abs(horizontal) > 0.3;
  const width = detail.offsetWidth;
  const height = detail.offsetHeight;
  const gap = 12;
  let x = node.x - width / 2;
  let y = vertical < 0 ? node.y - height - gap : node.y + gap;
  if (side) {
    x = horizontal > 0 ? node.x + gap : node.x - width - gap;
    y = node.y - height / 2;
  }
  detail.style.left = clamp(x, 0, geometry.width - width) + "px";
  detail.style.top = clamp(y, 0, geometry.height - height) + "px";
}

function providerStatus(stat, axis) {
  const telemetry = telemetryView.telemetry;
  if (stat.id === "physique" || stat.id === "discipline")
    return [telemetry.meta.syncStatus.appleHealth, axis.lastSynced];
  if (stat.id === "cognition")
    return [axis.lastSynced ? "synced" : "not_synced", axis.lastSynced];
  const key =
    stat.id === "tactics"
      ? "chesstempo"
      : stat.id === "analytics"
        ? "leetcode"
        : "duolingo";
  return [telemetry.meta.syncStatus[key], axis.lastSynced];
}

function formatSync(status, timestamp) {
  if (status === "stale") return "STALE";
  if (!timestamp) return "NOT SYNCED";
  const age = Date.now() - Date.parse(timestamp);
  if (!Number.isFinite(age) || age < 0 || age > 12 * 60 * 60 * 1000)
    return "STALE";
  const hours = Math.floor(age / (60 * 60 * 1000));
  return `SYNCED • ${hours === 0 ? "<1" : hours}H AGO`;
}

function axisGoal(stat, axis) {
  if (stat.id === "tactics")
    return axis.goal == null ? "SET IN JSON" : `${axis.goal} rating`;
  if (stat.id === "analytics")
    return axis.goal == null ? "SET IN JSON" : `${axis.goal} weighted pts / 7d`;
  if (stat.id === "linguistics")
    return axis.goal == null ? "SET IN JSON" : `${axis.goal} days`;
  return stat.goal;
}

function axisRaw(stat, axis) {
  if (stat.id === "tactics") return `${Math.round(axis.rawMetric)} rating`;
  if (stat.id === "analytics") {
    const { easy, medium, hard } = axis.breakdown;
    return `${Math.round(axis.rawMetric)} · E${easy} M${medium} H${hard}`;
  }
  if (stat.id === "physique") {
    const { cardio, strength } = axis.components;
    return `Run ${cardio.runSessions7d} · Soccer ${cardio.soccerSessions7d} · Lift ${strength.completedSessions7d}`;
  }
  if (stat.id === "discipline")
    return `${axis.rawMetric.toFixed(1)}h avg · ${axis.sleepLastNightHrs.toFixed(1)}h last`;
  if (stat.id === "linguistics")
    return `${Math.round(axis.rawMetric)} days · ${Math.round(axis.xpToday)} XP`;
  return axis.activeBook || "No active book";
}

function activityFor(stat, axis) {
  if (stat.id === "tactics") return axis.activityTodayPct;
  if (stat.id === "analytics") {
    const points =
      axis.breakdown.easy + 2 * axis.breakdown.medium + 3 * axis.breakdown.hard;
    return axis.goal > 0 ? Math.min(100, (points / axis.goal) * 100) : 0;
  }
  if (stat.id === "physique") {
    const { dailyFloor } = axis.components;
    return (
      ((dailyFloor.plankDoneToday ? 1 : 0) +
        (dailyFloor.pushupDoneToday ? 1 : 0) +
        Math.min(1, dailyFloor.stepsToday / dailyFloor.stepsTarget)) *
      (100 / 3)
    );
  }
  if (stat.id === "discipline")
    return Math.min(100, (axis.sleepLastNightHrs / axis.sleepTargetHrs) * 100);
  if (stat.id === "linguistics") return Math.min(100, axis.xpToday);
  return axis.loggedToday ? 100 : 0;
}

function configureActions(stat, axis) {
  const visibleActions =
    stat.id === "physique"
      ? ["run", "soccer", "lift", "floor"]
      : stat.id === "cognition"
        ? ["paper", "finish-book"]
        : [];
  for (const button of detail.querySelectorAll("[data-action]")) {
    button.hidden = !visibleActions.includes(button.dataset.action);
    button.disabled = !isNative;
  }
  const floor = detail.querySelector('[data-action="floor"]');
  if (floor)
    floor.disabled =
      !isNative ||
      (axis.components?.dailyFloor.plankDoneToday &&
        axis.components.dailyFloor.pushupDoneToday);
  const paper = detail.querySelector('[data-action="paper"]');
  if (paper) paper.disabled = !isNative || axis.loggedToday;
  const finish = detail.querySelector('[data-action="finish-book"]');
  if (finish) finish.disabled = !isNative || !axis.activeBook.trim();
}

function updateDetail(index, animateHistory = false) {
  const stat = stats[index];
  const axis = telemetryView.telemetry.axes[stat.id];
  const [syncStatus, lastSynced] = providerStatus(stat, axis);
  const scores = Array.isArray(axis.trend14d) ? axis.trend14d : [];
  const trend = scores.length ? scores : Array(14).fill(0);
  byId("detail-name").textContent = stat.label;
  byId("detail-source").textContent = stat.source;
  byId("detail-current").textContent = displayed[index].toFixed(1);
  byId("detail-target").textContent = axisGoal(stat, axis);
  byId("detail-activity").textContent = `${Math.round(stat.dailyActivity)}%`;
  byId("detail-raw-label").textContent = stat.rawLabel + ":";
  byId("detail-raw").textContent = axisRaw(stat, axis);
  const scoreStatus = byId("detail-score-status");
  scoreStatus.textContent =
    ["tactics", "analytics", "linguistics"].includes(stat.id) &&
    axis.goal == null
      ? "GOAL REQUIRED"
      : stat.rusting
        ? "DECAYING"
        : stat.current >= 9.99
          ? "GOAL MET"
          : "";
  scoreStatus.hidden = !scoreStatus.textContent;
  byId("detail-sync").textContent = formatSync(syncStatus, lastSynced);
  const low = Math.min(...trend);
  const span = Math.max(0.2, Math.max(...trend) - low);
  const points = trend
    .map(
      (score, day) =>
        2 +
        (day * 152) / (trend.length - 1) +
        "," +
        (25 - (22 * (score - low)) / span),
    )
    .join(" ");
  byId("history-line").setAttribute("points", points);
  byId("history-fill").setAttribute("points", points + " 154,30 2,30");
  byId("history").setAttribute(
    "aria-label",
    `14-day score history, from ${Number(trend[0]).toFixed(1)} to ${Number(trend.at(-1)).toFixed(1)}`,
  );
  configureActions(stat, axis);
  if (animateHistory && !reduceMotion.matches) {
    const line = byId("history-line");
    line.classList.remove("drawing");
    void line.getBoundingClientRect();
    line.classList.add("drawing");
  }
}

function showAxis(index) {
  if (!geometry) return;
  detail.classList.toggle(
    "moving",
    active >= 0 && index >= 0 && index !== active,
  );
  const changed = active !== index || detail.inert;
  active = index;
  radar.classList.toggle("has-axis", index >= 0);
  for (const [axis, button] of [...axes.children].entries()) {
    button.classList.toggle("active", axis === index);
    button.setAttribute("aria-expanded", String(axis === index));
    button.setAttribute("aria-pressed", String(axis === pinned));
    byId("leader-" + axis).classList.toggle("active", axis === index);
    byId("vertex-" + axis).classList.toggle("active", axis === index);
  }
  detail.inert = index < 0;
  detail.setAttribute("aria-hidden", String(index < 0));
  detail.classList.toggle("visible", index >= 0);
  detail.classList.toggle("pinned", pinned >= 0);
  const wedge = byId("active-wedge");
  if (index < 0) {
    wedge.removeAttribute("d");
    return;
  }
  const angle = index * axisStep - Math.PI / 2;
  const extent = geometry.rim + 12;
  const edge = (offset) =>
    geometry.x +
    Math.cos(angle + offset) * extent +
    "," +
    (geometry.y + Math.sin(angle + offset) * extent);
  wedge.setAttribute(
    "d",
    "M" +
      geometry.x +
      "," +
      geometry.y +
      " L" +
      edge(-axisStep / 2) +
      " A" +
      extent +
      "," +
      extent +
      " 0 0 1 " +
      edge(axisStep / 2) +
      " Z",
  );
  updateDetail(index, changed);
  positionDetail(index);
  byId("hint").classList.add("used");
}

function cancelClose() {
  clearTimeout(closeTimer);
}

function scheduleClose() {
  cancelClose();
  closeTimer = window.setTimeout(() => {
    if (
      pinned < 0 &&
      !radar.querySelector(":focus-visible") &&
      !detail.contains(document.activeElement)
    )
      showAxis(-1);
  }, closeDelay);
}

function axisAt(event) {
  const ring = event.target.closest(".rim-axis, .target-handle");
  if (ring) return Number(ring.dataset.index);
  const bounds = radar.getBoundingClientRect();
  const angle = Math.atan2(
    event.clientY - bounds.top - geometry.y,
    event.clientX - bounds.left - geometry.x,
  );
  return (
    (Math.round((angle + Math.PI / 2) / axisStep) + stats.length) % stats.length
  );
}

function togglePin(index) {
  cancelClose();
  pinned = pinned === index ? -1 : index;
  showAxis(index);
}

radar.addEventListener("pointermove", (event) => {
  if (!geometry || drag?.moving || pinned >= 0 || event.pointerType === "touch")
    return;
  cancelClose();
  if (detail.contains(event.target) || event.target.closest(".is-dragging"))
    return;
  const index = axisAt(event);
  if (active !== index) showAxis(index);
});
radar.addEventListener("pointerleave", scheduleClose);
radar.addEventListener("focusout", scheduleClose);
radar.addEventListener("focusin", (event) => {
  cancelClose();
  const rim = event.target.closest(".rim-axis");
  if (rim && Number(rim.dataset.index) !== keyboardAxis) {
    byId("axis-" + keyboardAxis).tabIndex = -1;
    keyboardAxis = Number(rim.dataset.index);
    rim.tabIndex = 0;
  }
  const axis = event.target.closest(".rim-axis, .target-handle");
  if (axis && pinned < 0 && event.target.matches(":focus-visible"))
    showAxis(Number(axis.dataset.index));
});
detail.addEventListener("click", (event) => {
  // The hover card can cover the ring before the pointer clicks it.
  if (active >= 0 && !event.target.closest("button")) togglePin(active);
});
widget.addEventListener("click", (event) => {
  if (pinned < 0 || radar.contains(event.target)) return;
  pinned = -1;
  showAxis(-1);
});
radar.addEventListener("click", (event) => {
  if (
    !geometry ||
    suppressClick ||
    detail.contains(event.target) ||
    event.target.closest(".target-handle")
  )
    return;
  togglePin(axisAt(event));
});
radar.addEventListener("keydown", (event) => {
  const axis = event.target.closest(".rim-axis");
  if (!axis) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    if (!event.repeat) togglePin(Number(axis.dataset.index));
    return;
  }
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key))
    return;
  event.preventDefault();
  const step = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1;
  byId(
    "axis-" +
      ((Number(axis.dataset.index) + step + stats.length) % stats.length),
  ).focus();
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || active < 0) return;
  const axis = byId("axis-" + active);
  const returnFocus = detail.contains(document.activeElement);
  pinned = -1;
  if (returnFocus) axis.focus();
  showAxis(-1);
});
compactToggle.addEventListener("click", () => {
  compactToggle.focus({ preventScroll: true });
  const compact = widget.classList.toggle("compact");
  cancelClose();
  pinned = -1;
  showAxis(-1);
  compactToggle.setAttribute("aria-pressed", String(compact));
  compactToggle.title = compact ? "Show clock" : "Compact mode";
});
new ResizeObserver(buildChart).observe(radar);

function setTarget(index, value) {
  stats[index].target = clamp(Math.round(value * 10) / 10, 0, 10);
  renderTargets();
  updateScores();
  if (active === index) updateDetail(index);
}

chart.addEventListener("pointerdown", (event) => {
  const handle = event.target.closest(".target-handle");
  if (!handle || event.button !== 0) return;
  event.preventDefault();
  handle.focus();
  handle.setPointerCapture(event.pointerId);
  handle.classList.add("is-dragging");
});
chart.addEventListener("pointermove", (event) => {
  const handle = event.target.closest(".target-handle");
  if (!handle?.hasPointerCapture(event.pointerId)) return;
  const index = Number(handle.dataset.index);
  const angle = index * axisStep - Math.PI / 2;
  const bounds = chart.getBoundingClientRect();
  const x = event.clientX - bounds.left - geometry.x;
  const y = event.clientY - bounds.top - geometry.y;
  setTarget(
    index,
    ((x * Math.cos(angle) + y * Math.sin(angle)) * 10) / geometry.radius,
  );
});
chart.addEventListener("lostpointercapture", (event) =>
  event.target.classList.remove("is-dragging"),
);
chart.addEventListener("keydown", (event) => {
  const handle = event.target.closest(".target-handle");
  if (!handle) return;
  const index = Number(handle.dataset.index);
  const step = event.shiftKey ? 0.5 : 0.1;
  const target = stats[index].target;
  const values = {
    ArrowUp: target + step,
    ArrowRight: target + step,
    ArrowDown: target - step,
    ArrowLeft: target - step,
    Home: 0,
    End: 10,
  };
  if (!Object.prototype.hasOwnProperty.call(values, event.key)) return;
  event.preventDefault();
  setTarget(index, values[event.key]);
});

function settleScores() {
  cancelAnimationFrame(springFrame);
  springFrame = 0;
  stats.forEach((stat, index) => {
    displayed[index] = stat.current;
  });
  if (geometry) {
    renderCurrent();
    updateDisplayedScores();
    byId("spring-sweep").classList.remove("is-sweeping");
  }
}

function animateScores(from) {
  if (!geometry || reduceMotion.matches || !visible) {
    settleScores();
    return;
  }
  if (
    from.every((value, index) => Math.abs(value - stats[index].current) < 0.001)
  ) {
    settleScores();
    return;
  }
  cancelAnimationFrame(springFrame);
  const sweep = byId("spring-sweep");
  sweep.classList.remove("is-sweeping");
  void sweep.getBoundingClientRect();
  sweep.classList.add("is-sweeping");
  let lastFrame = 0;
  const started = performance.now();
  const frame = (now) => {
    const progress = Math.min(1, (now - started) / 760);
    if (progress === 1) {
      springFrame = 0;
      stats.forEach((item, axis) => {
        displayed[axis] = item.current;
      });
      renderCurrent();
      updateDisplayedScores();
      return;
    }
    if (now - lastFrame >= 1000 / 30) {
      lastFrame = now;
      const spring = 1 - Math.exp(-7.5 * progress) * Math.cos(11 * progress);
      stats.forEach((item, axis) => {
        displayed[axis] = from[axis] + (item.current - from[axis]) * spring;
      });
      renderCurrent();
      updateDisplayedScores();
    }
    springFrame = requestAnimationFrame(frame);
  };
  springFrame = requestAnimationFrame(frame);
}

function connectionStatus() {
  const telemetry = telemetryView.telemetry;
  const statuses = [
    [telemetry.meta.syncStatus.chesstempo, telemetry.axes.tactics.lastSynced],
    [telemetry.meta.syncStatus.leetcode, telemetry.axes.analytics.lastSynced],
    [telemetry.meta.syncStatus.duolingo, telemetry.axes.linguistics.lastSynced],
    [
      telemetry.meta.syncStatus.appleHealth,
      telemetry.axes.discipline.lastSynced,
    ],
  ];
  if (statuses.some(([status]) => status === "stale")) return "STALE";
  if (statuses.some(([status, timestamp]) => status !== "synced" || !timestamp))
    return "NOT SYNCED";
  const oldestSync = statuses
    .map(([, timestamp]) => Date.parse(timestamp))
    .reduce((oldest, timestamp) => Math.min(oldest, timestamp), Infinity);
  return formatSync("synced", new Date(oldestSync).toISOString());
}

function updateDayProgress() {
  const progress =
    hasTelemetry && isNative
      ? telemetryView.telemetry.meta.dayProgressPct
      : null;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const elapsed =
    progress == null
      ? ((now - start) / (end - start)) * 100
      : clamp(progress, 0, 100);
  const percent = Math.floor(elapsed);
  dayMeter.style.setProperty("--day-unfilled", `${100 - elapsed}%`);
  dayMeter.setAttribute("aria-valuenow", percent);
  dayValue.textContent = `${percent}%`;
}

function applyTelemetryView(view, animate = true) {
  if (!view?.telemetry?.axes || !view.scores)
    throw new Error("The telemetry response has an invalid shape.");
  const from = [...displayed];
  const firstUpdate = !hasTelemetry;
  telemetryView = view;
  hasTelemetry = true;
  for (const [index, stat] of stats.entries()) {
    const axis = view.telemetry.axes[stat.id];
    const score = Number(view.scores[stat.id]);
    if (!axis || !Number.isFinite(score))
      throw new Error(`Telemetry is missing ${stat.id} data.`);
    stat.current = clamp(score, 0, 10);
    stat.goal = axisGoal(stat, axis);
    stat.dailyActivity = clamp(activityFor(stat, axis), 0, 100);
    stat.raw = axisRaw(stat, axis);
    stat.trend14d = axis.trend14d;
    stat.rusting =
      stat.id === "cognition" &&
      axis.hoursSinceLastLog > axis.decayRule.graceHours;
    const vertex = byId("vertex-" + index);
    const grain = byId("grain-" + index);
    vertex?.classList.toggle("vertex-rusting", stat.rusting);
    grain?.classList.toggle("is-rusting", stat.rusting);
  }
  updateScores();
  byId("data-status").textContent = isNative ? "LIVE DATA" : "LOCAL DATA";
  byId("connection-status").textContent = connectionStatus();
  updateDayProgress();
  if (active >= 0) updateDetail(active, true);
  if (firstUpdate || !animate) {
    settleScores();
  } else {
    animateScores(from);
  }
}

async function runAction(command, args) {
  if (!isNative) return;
  try {
    const view = await invoke(command, args);
    applyTelemetryView(view);
  } catch (error) {
    console.error(`Could not run ${command}:`, error);
    if (active >= 0) byId("detail-sync").textContent = "STALE";
  }
}

detail.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button || button.disabled) return;
  event.stopPropagation();
  const action = button.dataset.action;
  if (action === "run" || action === "soccer") {
    await runAction("log_physique_event", { kind: action });
  } else if (action === "lift") {
    const kind = window.prompt(
      "Log which strength session? Enter upper or lower.",
    );
    if (kind == null) return;
    const normalizedKind = kind.trim().toLowerCase();
    if (normalizedKind !== "upper" && normalizedKind !== "lower") {
      console.error("Strength session must be either upper or lower.");
      return;
    }
    await runAction("log_physique_event", { kind: normalizedKind });
  } else if (action === "floor") {
    const floor = telemetryView.telemetry.axes.physique.components.dailyFloor;
    if (!floor.plankDoneToday)
      await runAction("log_physique_event", { kind: "plank" });
    if (
      !telemetryView.telemetry.axes.physique.components.dailyFloor
        .pushupDoneToday
    )
      await runAction("log_physique_event", { kind: "pushup" });
  } else if (action === "paper") {
    await runAction("log_paper_reading");
  } else if (action === "finish-book") {
    const nextTitle = window.prompt("Enter the next book title.");
    if (nextTitle == null || !nextTitle.trim()) return;
    await runAction("finish_book", { nextTitle });
  }
});
const dateFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const clock = byId("clock");
const date = byId("date");
const dayMeter = byId("day-meter");
const dayValue = byId("day-value");
const secondsFill = byId("seconds-fill");
let displayedMinute;
let ambientTimer;

function tick() {
  const now = new Date();
  const minute = Math.floor(now.getTime() / 60000);
  if (displayedMinute !== minute) {
    displayedMinute = minute;
    const time = timeFormat.format(now);
    clock.textContent = time;
    clock.dateTime = time;
    date.textContent = dateFormat.format(now).replace(",", " ·");
    date.dateTime = now.toLocaleDateString("sv-SE");
    updateDayProgress();
  }
}

function paintAmbientFrame() {
  const seconds = Date.now() / 1000;
  const wave = (period) => (1 + Math.sin((seconds * 2 * Math.PI) / period)) / 2;
  if (reduceMotion.matches) {
    widget.style.setProperty(
      "--ambient-color",
      (0.68 + wave(60) * 0.16).toFixed(3),
    );
    return;
  }

  widget.style.setProperty("--ambient-x", `${(wave(28) * 4 - 2).toFixed(2)}%`);
  widget.style.setProperty(
    "--ambient-y",
    `${(wave(37) * 3 - 1.5).toFixed(2)}%`,
  );
  dayMeter.style.setProperty("--day-sheen", `${Math.round(wave(21) * 100)}%`);
  secondsFill.style.transform = `scaleX(${((seconds % 60) / 60).toFixed(4)})`;
  chart.style.setProperty(
    "--dash-travel",
    `${((seconds % 4) * -3).toFixed(2)}`,
  );
  chart.style.setProperty(
    "--radar-light",
    (0.75 + wave(7.5) * 0.25).toFixed(3),
  );
  chart.style.setProperty("--edge-light", (0.08 + wave(7.5) * 0.16).toFixed(3));
  chart.style.setProperty("--rust-light", (0.42 + wave(4.5) * 0.25).toFixed(3));
}

function resetAmbientTimer() {
  window.clearInterval(ambientTimer);
  if (!visible) return;
  paintAmbientFrame();
  // Slow ambient effects share a paint cadence. Short skill changes use the 30 fps spring.
  ambientTimer = window.setInterval(
    paintAmbientFrame,
    reduceMotion.matches ? 1000 : 250,
  );
}

reduceMotion.addEventListener("change", () => {
  if (reduceMotion.matches) settleScores();
  resetAmbientTimer();
});

async function syncVisibility() {
  const check = ++visibilityCheck;
  let next = !document.hidden;
  if (next && isNative && isWindows) {
    try {
      next = await invoke("desktop_is_foreground");
    } catch (error) {
      console.warn("Desktop visibility could not be checked:", error);
    }
  }
  if (check !== visibilityCheck) return;
  if (next !== visible) {
    visible = next;
    document.documentElement.classList.toggle("animations-paused", !visible);
    if (!visible && springFrame) settleScores();
    resetAmbientTimer();
  }
  if (visible) tick();
}

tick();
document.documentElement.classList.add("animations-paused");
syncVisibility();
document.addEventListener("visibilitychange", syncVisibility);
window.setInterval(syncVisibility, 1000);

if (isNative) {
  widget.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    if (event.target.closest("button, .detail, .target-handle")) return;
    const scale = window.devicePixelRatio;
    drag = {
      id: event.pointerId,
      x: isWindows ? event.clientX : event.screenX,
      y: isWindows ? event.clientY : event.screenY,
      grabX: Math.round(event.clientX * scale),
      grabY: Math.round(event.clientY * scale),
      moving: false,
    };
    // The wallpaper plugin already forwards the pressed pointer outside the window.
    if (!isWindows) event.target.setPointerCapture(event.pointerId);
  });
  window.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moving) {
      const x = isWindows ? event.clientX : event.screenX;
      const y = isWindows ? event.clientY : event.screenY;
      if (Math.hypot(x - drag.x, y - drag.y) <= 5) return;
      drag.moving = true;
      suppressClick = true;
      cancelClose();
      pinned = -1;
      showAxis(-1);
      document.documentElement.classList.add("dragging");
      if (!isWindows) {
        getCurrentWindow().startDragging().catch(console.error);
        return;
      }
    }
    if (isWindows) {
      const { grabX, grabY } = drag;
      invoke("move_desktop_widget", { grabX, grabY }).catch(console.error);
    }
  });
  const endDrag = (event) => {
    if (event.type !== "blur" && drag?.id !== event.pointerId) return;
    drag = undefined;
    document.documentElement.classList.remove("dragging");
  };
  if (!isWindows) widget.addEventListener("lostpointercapture", endDrag);
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  window.addEventListener("blur", endDrag);
  widget.addEventListener(
    "click",
    (event) => {
      if (suppressClick && event.detail > 0) {
        suppressClick = false;
        event.stopPropagation();
      }
    },
    true,
  );
}

if (isNative) {
  (async () => {
    try {
      await listen("telemetry-updated", (event) =>
        applyTelemetryView(event.payload),
      );
      applyTelemetryView(await invoke("get_telemetry"), false);
    } catch (error) {
      console.error("Could not initialize telemetry:", error);
    }
  })();
} else {
  applyTelemetryView(emptyView, false);
}
