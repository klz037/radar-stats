import { invoke } from '@tauri-apps/api/core';
import { Effect, getCurrentWindow } from '@tauri-apps/api/window';

const stats = [
  { id: 'blitz', label: 'Blitz', shortLabel: 'Blitz', current: 78, target: 91, dailyActivity: 64, source: 'Chess.com', raw: '1,284 rating', trend: 1.3 },
  { id: 'tactics', label: 'Tactics', shortLabel: 'Tactics', current: 57, target: 84, dailyActivity: 82, source: 'ChessTempo', raw: '1,742 rating', trend: 0.7 },
  { id: 'problem-solving', label: 'Problem solving', shortLabel: 'Problem', current: 68, target: 86, dailyActivity: 41, source: 'LeetCode', raw: '112 solved', trend: 1 },
  { id: 'language', label: 'Language', shortLabel: 'Lang', current: 43, target: 77, dailyActivity: 53, source: 'Duolingo', raw: '3-day streak', trend: -1.1, rusting: true },
  { id: 'fitness', label: 'Fitness', shortLabel: 'Fitness', current: 74, target: 89, dailyActivity: 72, source: 'Apple Health', raw: '21 km/wk', trend: 0.9 },
  { id: 'reading', label: 'Reading', shortLabel: 'Reading', current: 62, target: 82, dailyActivity: 28, source: 'Self-input', raw: '2 books/mo', trend: 0.6, confidence: 'self-reported' },
];

const byId = (id) => document.getElementById(id);
const widget = document.querySelector('.widget');
const radar = byId('radar');
const chart = byId('chart');
const axes = byId('axes');
const detail = byId('detail');
const compactToggle = byId('compact-toggle');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduceTransparency = window.matchMedia('(prefers-reduced-transparency: reduce)');
const isNative = Boolean(window.__TAURI_INTERNALS__);
const isWindows = navigator.userAgent.includes('Windows');
const axisStep = 2 * Math.PI / stats.length;
const closeDelay = 220;
const displayed = stats.map(({ current }) => current);
const history = stats.map(({ current, trend }, index) =>
  Array.from({ length: 14 }, (_, day) => Math.min(100, Math.max(0,
    current - trend * (13 - day) + Math.sin(day * 1.7 + index * 2) * 2,
  ))),
);

let geometry;
let active = -1;
let pinned = -1;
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
  return values.map((value, index) => {
    const { x, y } = point(index, geometry.radius * value / 100);
    return x + ',' + y;
  }).join(' ');
}

function renderCurrent() {
  const points = pointsFor(displayed);
  for (const id of ['current-shape', 'current-edge', 'current-halo', 'spring-sweep']) {
    byId(id).setAttribute('points', points);
  }
  for (const [index, value] of displayed.entries()) {
    const { x, y } = point(index, geometry.radius * value / 100);
    const { x: rx, y: ry } = point(index, geometry.rim - 17);
    for (const id of ['vertex-', 'grain-']) {
      const node = byId(id + index);
      node.setAttribute('cx', x);
      node.setAttribute('cy', y);
    }
    const leader = byId('leader-' + index);
    leader.setAttribute('x1', x);
    leader.setAttribute('y1', y);
    leader.setAttribute('x2', rx);
    leader.setAttribute('y2', ry);
  }
}

function renderTargets() {
  byId('target-shape').setAttribute('points', pointsFor(stats.map(({ target }) => target)));
  for (const [index, stat] of stats.entries()) {
    const node = byId('target-' + index);
    const { x, y } = point(index, geometry.radius * stat.target / 100);
    node.setAttribute('cx', x);
    node.setAttribute('cy', y);
    node.setAttribute('aria-valuenow', stat.target);
  }
}

function updateScores() {
  byId('overall-score').textContent = Math.round(stats.reduce((sum, stat) => sum + stat.current, 0) / stats.length);
  for (const [index, stat] of stats.entries()) {
    const axis = byId('axis-' + index);
    axis.querySelector('.rim-value').textContent = stat.current;
    axis.style.setProperty('--activity', stat.dailyActivity);
    axis.setAttribute('aria-label', stat.label + ', score ' + stat.current + ', target ' + stat.target +
      ', daily activity ' + stat.dailyActivity + ' percent' + (stat.confidence ? ', self-reported' : ''));
  }
}

function buildChart() {
  const { clientWidth: width, clientHeight: height } = radar;
  if (!width || !height || (width === geometry?.width && height === geometry?.height)) return;
  const focusId = radar.contains(document.activeElement) ? document.activeElement.id : '';
  const radius = Math.max(24, Math.min(width / 2 - 53, height / 2 - 63));
  geometry = { width, height, x: width / 2, y: height / 2, radius, rim: radius + 24 };
  chart.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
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
  ${[20, 40, 60, 80, 100].map((value, index) => `<polygon class="grid-ring" style="animation-delay:${index * -2.8}s" points="${pointsFor(stats.map(() => value))}" />`).join('')}
  ${stats.map((_, index) => { const { x, y } = point(index, radius); return `<line class="axis-spoke" x1="${geometry.x}" y1="${geometry.y}" x2="${x}" y2="${y}" />`; }).join('')}
  <polygon id="target-shape" class="target-shape" />
  <polygon id="current-shape" class="current-shape" />
  <polygon id="current-halo" class="current-edge-halo" />
  <polygon id="current-edge" class="current-edge" />
  <polygon id="spring-sweep" class="spring-sweep" pathLength="1000" />
  ${stats.map((stat, index) => `<circle id="grain-${index}" class="rust-grain ${stat.rusting ? 'is-rusting' : ''}" r="11" />
    <circle id="vertex-${index}" class="vertex ${stat.rusting ? 'vertex-rusting' : ''}" r="3.1" style="animation-delay:${index * -1.4}s" />
    <line id="leader-${index}" class="leader" />
    <circle id="target-${index}" class="target-handle" data-index="${index}" r="8" role="slider" tabindex="0" aria-label="${stat.label} target" aria-valuemin="0" aria-valuemax="100" />`).join('')}`;

  axes.innerHTML = stats.map((stat, index) => {
    const { x, y } = point(index, geometry.rim);
    return `<button id="axis-${index}" class="rim-axis${y < geometry.y ? ' upper' : ''}" type="button" data-index="${index}" aria-controls="detail" aria-pressed="false" style="left:${x}px;top:${y}px;--ring-delay:${index * -0.7}s;--ring-enter:${index * 65}ms">
      <svg class="rim-ring" viewBox="0 0 34 34" aria-hidden="true">
        <circle class="ring-track" cx="17" cy="17" r="14" />
        <circle class="ring-progress" cx="17" cy="17" r="14" pathLength="100" stroke="url(#activity-gradient)" transform="rotate(-90 17 17)" />
        <circle class="ring-flow" cx="17" cy="17" r="14" pathLength="100" transform="rotate(-90 17 17)" />
      </svg>
      <span class="rim-value" aria-hidden="true"></span>
      <span class="rim-label" aria-hidden="true">${stat.shortLabel}${stat.confidence ? ' ◌' : ''}</span>
    </button>`;
  }).join('');

  renderTargets();
  renderCurrent();
  updateScores();
  showAxis(active);
  if (focusId && focusId !== 'radar') byId(focusId)?.focus({ preventScroll: true });
}

function positionDetail(index) {
  const node = point(index, geometry.radius);
  const horizontal = Math.sin(index * axisStep);
  const vertical = -Math.cos(index * axisStep);
  const width = detail.offsetWidth;
  const height = detail.offsetHeight;
  const gap = 12;
  let x = node.x - width / 2;
  let y = vertical < 0 ? node.y - height - gap : node.y + gap;
  if (Math.abs(horizontal) > 0.3) {
    x = horizontal > 0 ? node.x + gap : node.x - width - gap;
    y = node.y - height / 2;
  }
  detail.style.left = clamp(x, 0, geometry.width - width) + 'px';
  detail.style.top = clamp(y, 0, geometry.height - height) + 'px';
}

function updateDetail(index, animateHistory = false) {
  const stat = stats[index];
  byId('detail-name').textContent = stat.label;
  byId('detail-source').textContent = stat.source;
  byId('detail-current').textContent = stat.current;
  byId('detail-target').textContent = stat.target + ' target';
  byId('detail-raw').textContent = stat.raw;
  const gap = byId('detail-gap');
  gap.textContent = stat.rusting ? 'Rusting' : stat.current >= stat.target ? 'At target' : 'Gap ' + (stat.target - stat.current);
  gap.classList.toggle('rust', Boolean(stat.rusting));
  byId('detail-sync').textContent = stat.confidence ? 'Self-reported sample' : 'Sample · not synced';
  const scores = history[index];
  const low = Math.min(...scores);
  const span = Math.max(1, Math.max(...scores) - low);
  byId('history-line').setAttribute('points', scores.map((score, day) =>
    (2 + day * 152 / (scores.length - 1)) + ',' + (27 - 24 * (score - low) / span),
  ).join(' '));
  if (animateHistory && !reduceMotion.matches) {
    const line = byId('history-line');
    line.classList.remove('drawing');
    void line.getBoundingClientRect();
    line.classList.add('drawing');
  }
}

function showAxis(index) {
  if (!geometry) return;
  const changed = active !== index || detail.inert;
  active = index;
  radar.classList.toggle('has-axis', index >= 0);
  for (const [axis, button] of [...axes.children].entries()) {
    button.classList.toggle('active', axis === index);
    button.setAttribute('aria-pressed', String(axis === pinned));
    byId('leader-' + axis).classList.toggle('active', axis === index);
    byId('vertex-' + axis).classList.toggle('active', axis === index);
  }
  detail.inert = index < 0;
  detail.setAttribute('aria-hidden', String(index < 0));
  detail.classList.toggle('visible', index >= 0);
  detail.classList.toggle('pinned', pinned >= 0);
  const wedge = byId('active-wedge');
  if (index < 0) {
    wedge.removeAttribute('d');
    return;
  }
  const angle = index * axisStep - Math.PI / 2;
  const extent = geometry.rim + 12;
  const edge = (offset) => (geometry.x + Math.cos(angle + offset) * extent) + ',' +
    (geometry.y + Math.sin(angle + offset) * extent);
  wedge.setAttribute('d', 'M' + geometry.x + ',' + geometry.y + ' L' + edge(-axisStep / 2) +
    ' A' + extent + ',' + extent + ' 0 0 1 ' + edge(axisStep / 2) + ' Z');
  updateDetail(index, changed);
  positionDetail(index);
  byId('hint').classList.add('used');
}

function cancelClose() {
  clearTimeout(closeTimer);
}

function scheduleClose() {
  cancelClose();
  closeTimer = window.setTimeout(() => {
    if (pinned < 0 && !radar.querySelector(':focus-visible') && !detail.contains(document.activeElement)) showAxis(-1);
  }, closeDelay);
}

function axisAt(event) {
  const ring = event.target.closest('.rim-axis, .target-handle');
  if (ring) return Number(ring.dataset.index);
  const bounds = radar.getBoundingClientRect();
  const angle = Math.atan2(event.clientY - bounds.top - geometry.y, event.clientX - bounds.left - geometry.x);
  return (Math.round((angle + Math.PI / 2) / axisStep) + stats.length) % stats.length;
}

function togglePin(index) {
  cancelClose();
  pinned = pinned === index ? -1 : index;
  showAxis(index);
}

radar.addEventListener('pointermove', (event) => {
  if (!geometry || drag?.moving || pinned >= 0 || event.pointerType === 'touch') return;
  cancelClose();
  if (detail.contains(event.target) || event.target.closest('.is-dragging')) return;
  const index = axisAt(event);
  if (active !== index) showAxis(index);
});
radar.addEventListener('pointerleave', scheduleClose);
radar.addEventListener('focusout', scheduleClose);
radar.addEventListener('focusin', (event) => {
  cancelClose();
  const axis = event.target.closest('.rim-axis, .target-handle');
  if (axis && pinned < 0 && event.target.matches(':focus-visible')) showAxis(Number(axis.dataset.index));
});
radar.addEventListener('click', (event) => {
  if (!geometry || suppressClick || detail.contains(event.target) || event.target.closest('.target-handle')) return;
  togglePin(axisAt(event));
});
radar.addEventListener('keydown', (event) => {
  const axis = event.target.closest('.rim-axis');
  if (!axis) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (!event.repeat) togglePin(Number(axis.dataset.index));
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const step = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
  byId('axis-' + ((Number(axis.dataset.index) + step + stats.length) % stats.length)).focus();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || active < 0) return;
  const axis = byId('axis-' + active);
  const returnFocus = detail.contains(document.activeElement);
  pinned = -1;
  if (returnFocus) axis.focus();
  showAxis(-1);
});
compactToggle.addEventListener('click', () => {
  compactToggle.focus({ preventScroll: true });
  const compact = widget.classList.toggle('compact');
  cancelClose();
  pinned = -1;
  showAxis(-1);
  compactToggle.setAttribute('aria-pressed', String(compact));
  compactToggle.title = compact ? 'Show clock' : 'Compact mode';
});
new ResizeObserver(buildChart).observe(radar);

function setTarget(index, value) {
  stats[index].target = clamp(Math.round(value), 0, 100);
  renderTargets();
  updateScores();
  if (active === index) updateDetail(index);
}

chart.addEventListener('pointerdown', (event) => {
  const handle = event.target.closest('.target-handle');
  if (!handle || event.button !== 0) return;
  event.preventDefault();
  handle.focus();
  handle.setPointerCapture(event.pointerId);
  handle.classList.add('is-dragging');
});
chart.addEventListener('pointermove', (event) => {
  const handle = event.target.closest('.target-handle');
  if (!handle?.hasPointerCapture(event.pointerId)) return;
  const index = Number(handle.dataset.index);
  const angle = index * axisStep - Math.PI / 2;
  const bounds = chart.getBoundingClientRect();
  const x = event.clientX - bounds.left - geometry.x;
  const y = event.clientY - bounds.top - geometry.y;
  setTarget(index, (x * Math.cos(angle) + y * Math.sin(angle)) * 100 / geometry.radius);
});
chart.addEventListener('lostpointercapture', (event) => event.target.classList.remove('is-dragging'));
chart.addEventListener('keydown', (event) => {
  const handle = event.target.closest('.target-handle');
  if (!handle) return;
  const index = Number(handle.dataset.index);
  const step = event.shiftKey ? 5 : 1;
  const target = stats[index].target;
  const values = { ArrowUp: target + step, ArrowRight: target + step, ArrowDown: target - step, ArrowLeft: target - step, Home: 0, End: 100 };
  if (!Object.prototype.hasOwnProperty.call(values, event.key)) return;
  event.preventDefault();
  setTarget(index, values[event.key]);
});

function settleScores() {
  cancelAnimationFrame(springFrame);
  springFrame = 0;
  stats.forEach((stat, index) => { displayed[index] = stat.current; });
  if (geometry) {
    renderCurrent();
    byId('spring-sweep').classList.remove('is-sweeping');
  }
}

function practiceStat(index) {
  const stat = stats[index];
  const from = [...displayed];
  stat.current = Math.min(100, stat.current + 7);
  stat.dailyActivity = Math.min(100, stat.dailyActivity + 3);
  stat.rusting = false;
  history[index][history[index].length - 1] = stat.current;
  byId('vertex-' + index).classList.remove('vertex-rusting');
  byId('grain-' + index).classList.remove('is-rusting');
  updateScores();
  if (active === index) updateDetail(index, true);
  if (reduceMotion.matches || !visible) {
    settleScores();
    return;
  }
  cancelAnimationFrame(springFrame);
  const sweep = byId('spring-sweep');
  sweep.classList.remove('is-sweeping');
  void sweep.getBoundingClientRect();
  sweep.classList.add('is-sweeping');
  let lastFrame = 0;
  const started = performance.now();
  const frame = (now) => {
    const progress = Math.min(1, (now - started) / 760);
    if (progress === 1) {
      springFrame = 0;
      stats.forEach((item, axis) => { displayed[axis] = item.current; });
      renderCurrent();
      return;
    }
    if (now - lastFrame >= 1000 / 30) {
      lastFrame = now;
      const spring = 1 - Math.exp(-7.5 * progress) * Math.cos(11 * progress);
      stats.forEach((item, axis) => { displayed[axis] = from[axis] + (item.current - from[axis]) * spring; });
      renderCurrent();
    }
    springFrame = requestAnimationFrame(frame);
  };
  springFrame = requestAnimationFrame(frame);
}
byId('practice').addEventListener('click', () => {
  if (active >= 0) practiceStat(active);
});
reduceMotion.addEventListener('change', () => {
  if (reduceMotion.matches) settleScores();
});

const dateFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function tick() {
  const now = new Date();
  const time = timeFormat.format(now);
  if (byId('clock').textContent !== time) {
    byId('clock').textContent = time;
    byId('clock').dateTime = time;
    byId('date').textContent = dateFormat.format(now).replace(',', ' ·');
    byId('date').dateTime = now.toLocaleDateString('sv-SE');
  }
  const seconds = now.getSeconds();
  byId('seconds-fill').classList.toggle('resetting', seconds === 0);
  byId('seconds-fill').style.transform = 'scaleX(' + (seconds + 1) / 60 + ')';
}

async function syncVisibility() {
  const check = ++visibilityCheck;
  let next = !document.hidden;
  if (next && isNative && isWindows) {
    try {
      next = await invoke('desktop_is_foreground');
    } catch (error) {
      console.warn('Desktop visibility could not be checked:', error);
    }
  }
  if (check !== visibilityCheck) return;
  visible = next;
  document.documentElement.classList.toggle('animations-paused', !visible);
  if (!visible && springFrame) settleScores();
  if (visible) tick();
}

tick();
syncVisibility();
document.addEventListener('visibilitychange', syncVisibility);
window.setInterval(syncVisibility, 1000);

if (isNative) {
  if (isWindows) {
    const windowHandle = getCurrentWindow();
    const syncMaterial = async () => {
      try {
        if (reduceTransparency.matches) await windowHandle.clearEffects();
        else await windowHandle.setEffects({ effects: [Effect.Acrylic, Effect.Blur], color: '#cc0a1020' });
      } catch (error) {
        console.warn('Native transparency preference could not be applied:', error);
      }
    };
    syncMaterial();
    reduceTransparency.addEventListener('change', syncMaterial);
  }

  widget.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    if (event.target.closest('button, .detail, .target-handle')) return;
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
  window.addEventListener('pointermove', (event) => {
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
      document.documentElement.classList.add('dragging');
      if (!isWindows) {
        getCurrentWindow().startDragging().catch(console.error);
        return;
      }
    }
    if (isWindows) {
      const { grabX, grabY } = drag;
      invoke('move_desktop_widget', { grabX, grabY }).catch(console.error);
    }
  });
  const endDrag = (event) => {
    if (event.type !== 'blur' && drag?.id !== event.pointerId) return;
    drag = undefined;
    document.documentElement.classList.remove('dragging');
  };
  if (!isWindows) widget.addEventListener('lostpointercapture', endDrag);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  window.addEventListener('blur', endDrag);
  widget.addEventListener('click', (event) => {
    if (suppressClick && event.detail > 0) {
      suppressClick = false;
      event.stopPropagation();
    }
  }, true);
}

if (new URLSearchParams(window.location.search).get('motion-demo') === 'spring-sweep') {
  window.setTimeout(() => practiceStat(stats.findIndex((stat) => stat.id === 'language')), 200);
}
