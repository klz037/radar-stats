import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

const stats = [
  {
    id: "blitz",
    label: "Blitz",
    shortLabel: "Blitz",
    current: 78,
    target: 91,
    dailyActivity: 64,
    source: "Chess.com",
    rawLabel: "Rating",
    raw: "1,284",
    trend: 1.3,
  },
  {
    id: "tactics",
    label: "Tactics",
    shortLabel: "Tactics",
    current: 57,
    target: 84,
    dailyActivity: 82,
    source: "ChessTempo",
    rawLabel: "Rating",
    raw: "1,742",
    trend: 0.7,
  },
  {
    id: "CP",
    label: "CP",
    shortLabel: "CP",
    current: 68,
    target: 86,
    dailyActivity: 41,
    source: "LeetCode",
    rawLabel: "Solved",
    raw: "112",
    trend: 1,
  },
  {
    id: "language",
    label: "Language",
    shortLabel: "Lang",
    current: 43,
    target: 77,
    dailyActivity: 53,
    source: "Duolingo",
    rawLabel: "Streak",
    raw: "3 days",
    trend: -1.1,
    rusting: true,
  },
  {
    id: "fitness",
    label: "Fitness",
    shortLabel: "Fitness",
    current: 74,
    target: 89,
    dailyActivity: 72,
    source: "Apple Health",
    rawLabel: "Distance",
    raw: "21 km/wk",
    trend: 0.9,
  },
  {
    id: "reading",
    label: "Reading",
    shortLabel: "Reading",
    current: 62,
    target: 82,
    dailyActivity: 28,
    source: "Self-input",
    rawLabel: "Pace",
    raw: "2 books/mo",
    trend: 0.6,
    confidence: "self-reported",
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
const history = stats.map(({ current, trend }, index) =>
  Array.from({ length: 14 }, (_, day) =>
    Math.min(
      100,
      Math.max(
        0,
        current - trend * (13 - day) + Math.sin(day * 1.7 + index * 2) * 2,
      ),
    ),
  ),
);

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
  const points = pointsFor(displayed);
  for (const id of [
    "current-shape",
    "current-edge",
    "current-halo",
    "spring-sweep",
  ]) {
    byId(id).setAttribute("points", points);
  }
  for (const [index, value] of displayed.entries()) {
    const { x, y } = point(index, (geometry.radius * value) / 100);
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
  const points = pointsFor(stats.map(({ target }) => target));
  byId("target-shape").setAttribute("points", points);
  byId("target-halo").setAttribute("points", points);
  for (const [index, stat] of stats.entries()) {
    const node = byId("target-" + index);
    const { x, y } = point(index, (geometry.radius * stat.target) / 100);
    const angle = (index * 360) / stats.length;
    node.setAttribute("transform", `translate(${x} ${y}) rotate(${angle})`);
    node.setAttribute("aria-valuenow", stat.target);
  }
}

function updateScores() {
  for (const [index, stat] of stats.entries()) {
    const axis = byId("axis-" + index);
    axis.style.setProperty("--activity", stat.dailyActivity);
    axis.setAttribute(
      "aria-label",
      stat.label +
        ", score " +
        stat.current +
        ", target " +
        stat.target +
        ", daily activity " +
        stat.dailyActivity +
        " percent" +
        (stat.confidence ? ", self-reported" : ""),
    );
  }
}

function updateDisplayedScores() {
  for (const [index, value] of displayed.entries()) {
    const score = String(Math.round(value));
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
    <g id="target-${index}" class="target-handle" data-index="${index}" role="slider" tabindex="0" aria-label="${stat.label} target" aria-valuemin="0" aria-valuemax="100">
      <rect class="target-hit" x="-14" y="-14" width="28" height="28" rx="6" />
      <path class="target-mark" d="M-8 3 0 -2 8 3" />
    </g>`,
    )
    .join("")}`;

  axes.innerHTML = stats
    .map((stat, index) => {
      const { x, y } = point(index, geometry.rim);
      return `<button id="axis-${index}" class="rim-axis${y < geometry.y ? " upper" : ""}" type="button" data-index="${index}" tabindex="${index === keyboardAxis ? 0 : -1}" aria-controls="detail" aria-expanded="false" aria-pressed="false" style="left:${x}px;top:${y}px;--ring-enter:${index * 65}ms">
      <svg class="rim-ring" viewBox="0 0 34 34" aria-hidden="true">
        <circle class="ring-track" cx="17" cy="17" r="14" />
        <circle class="ring-progress" cx="17" cy="17" r="14" pathLength="100" stroke="url(#activity-gradient)" transform="rotate(-90 17 17)" />
        <circle class="ring-flow" cx="17" cy="17" r="14" pathLength="100" transform="rotate(-90 17 17)" />
      </svg>
      <span class="rim-value" aria-hidden="true"></span>
      <span class="rim-label" aria-hidden="true">${stat.shortLabel}${stat.confidence ? " ◌" : ""}</span>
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

function updateDetail(index, animateHistory = false) {
  const stat = stats[index];
  byId("detail-name").textContent = stat.label;
  byId("detail-source").textContent = stat.confidence
    ? "Self-reported"
    : stat.source;
  byId("detail-current").textContent = Math.round(displayed[index]);
  byId("detail-target").textContent = stat.target;
  byId("detail-activity").textContent = stat.dailyActivity + "%";
  byId("detail-raw-label").textContent = stat.rawLabel + ":";
  byId("detail-raw").textContent = stat.raw;
  const status = byId("detail-score-status");
  status.textContent = stat.rusting
    ? "Skill decaying"
    : stat.current >= stat.target
      ? "At target"
      : "";
  status.hidden = !status.textContent;
  byId("detail-sync").textContent = stat.confidence ? "Preview" : "Not synced";
  const scores = history[index];
  const low = Math.min(...scores);
  const span = Math.max(20, Math.max(...scores) - low);
  const points = scores
    .map(
      (score, day) =>
        2 +
        (day * 152) / (scores.length - 1) +
        "," +
        (25 - (22 * (score - low)) / span),
    )
    .join(" ");
  byId("history-line").setAttribute("points", points);
  byId("history-fill").setAttribute("points", points + " 154,30 2,30");
  byId("history").setAttribute(
    "aria-label",
    `14-day sample score history, from ${Math.round(scores[0])} to ${Math.round(scores.at(-1))}`,
  );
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
  stats[index].target = clamp(Math.round(value), 0, 100);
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
    ((x * Math.cos(angle) + y * Math.sin(angle)) * 100) / geometry.radius,
  );
});
chart.addEventListener("lostpointercapture", (event) =>
  event.target.classList.remove("is-dragging"),
);
chart.addEventListener("keydown", (event) => {
  const handle = event.target.closest(".target-handle");
  if (!handle) return;
  const index = Number(handle.dataset.index);
  const step = event.shiftKey ? 5 : 1;
  const target = stats[index].target;
  const values = {
    ArrowUp: target + step,
    ArrowRight: target + step,
    ArrowDown: target - step,
    ArrowLeft: target - step,
    Home: 0,
    End: 100,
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

function practiceStat(index) {
  const stat = stats[index];
  const from = [...displayed];
  const recovered = stat.rusting;
  const previousActivity = stat.dailyActivity;
  stat.current = Math.min(100, stat.current + 7);
  stat.dailyActivity = Math.min(100, stat.dailyActivity + 3);
  stat.rusting = false;
  history[index][history[index].length - 1] = stat.current;
  const vertex = byId("vertex-" + index);
  vertex.classList.remove("vertex-rusting");
  byId("grain-" + index).classList.remove("is-rusting");
  updateScores();
  if (active === index) updateDetail(index, true);
  if (reduceMotion.matches || !visible) {
    settleScores();
    return;
  }
  if (recovered) vertex.classList.add("vertex-recovering");
  if (previousActivity < 100 && stat.dailyActivity === 100)
    byId("axis-" + index).classList.add("activity-complete");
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
byId("practice").addEventListener("click", () => {
  if (active >= 0) practiceStat(active);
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
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const elapsed = ((now - start) / (end - start)) * 100;
    const percent = Math.floor(elapsed);
    dayMeter.style.setProperty("--day-unfilled", `${100 - elapsed}%`);
    dayMeter.setAttribute("aria-valuenow", percent);
    dayValue.textContent = `${percent}%`;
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
  for (const [index, ring] of [...axes.children].entries()) {
    const shimmer = (seconds / 5.4 + index * 0.13) % 1;
    ring.style.setProperty(
      "--shimmer-offset",
      (-shimmer * stats[index].dailyActivity).toFixed(2),
    );
  }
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

if (
  new URLSearchParams(window.location.search).get("motion-demo") ===
  "spring-sweep"
) {
  window.setTimeout(
    () => practiceStat(stats.findIndex((stat) => stat.id === "language")),
    200,
  );
}
