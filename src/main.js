import { invoke } from '@tauri-apps/api/core';
import { Effect, getCurrentWindow } from '@tauri-apps/api/window';

const stats = [
  { id: 'blitz', label: 'Blitz', current: 78, target: 91, dailyActivity: 64, peak: 78 },
  { id: 'tactics', label: 'Tactics', current: 57, target: 84, dailyActivity: 82, peak: 57 },
  { id: 'problem-solving', label: 'Problem solving', current: 68, target: 86, dailyActivity: 41, peak: 68 },
  { id: 'language', label: 'Language', current: 43, target: 77, dailyActivity: 53, peak: 64, rusting: true },
  { id: 'fitness', label: 'Fitness', current: 74, target: 89, dailyActivity: 72, peak: 74 },
  { id: 'reading', label: 'Reading', current: 62, target: 82, dailyActivity: 28, peak: 62, confidence: 'self-reported' },
];

const chart = { center: 210, radius: 126, labelRadius: 172, rings: [0.2, 0.4, 0.6, 0.8, 1] };
const targetValues = stats.map((stat) => stat.target);
const currentValues = stats.map((stat) => stat.current);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function pointAt(index, radius) {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / stats.length;
  return { x: chart.center + Math.cos(angle) * radius, y: chart.center + Math.sin(angle) * radius, angle };
}

function pointsFor(values) {
  return values.map((value, index) => {
    const point = pointAt(index, chart.radius * (value / 100));
    return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
  }).join(' ');
}

function axisMarkup(stat, index) {
  const point = pointAt(index, chart.radius);
  const label = pointAt(index, chart.labelRadius);
  const anchor = Math.cos(point.angle) > 0.35 ? 'end' : Math.cos(point.angle) < -0.35 ? 'start' : 'middle';
  const labelY = label.y + (Math.sin(point.angle) > 0.55 ? 4 : Math.sin(point.angle) < -0.55 ? -2 : 3);
  return `<line class="axis-spoke" x1="${chart.center}" y1="${chart.center}" x2="${point.x.toFixed(2)}" y2="${point.y.toFixed(2)}" />
    <text class="axis-label" x="${label.x.toFixed(2)}" y="${labelY.toFixed(2)}" text-anchor="${anchor}">${stat.label.toUpperCase()}</text>`;
}

function radarMarkup() {
  const spokesAndLabels = stats.map(axisMarkup).join('');
  const rings = chart.rings.map((scale, index) => {
    const values = stats.map(() => scale * 100);
    return `<polygon class="grid-ring ring-${index + 1}" points="${pointsFor(values)}" />`;
  }).join('');
  const description = stats.map((stat) => `${stat.label} ${stat.current} of 100; target ${stat.target}`).join('. ');
  const vertices = stats.map((stat, index) => {
    const point = pointAt(index, chart.radius * (stat.current / 100));
    const classes = `vertex vertex-${index + 1}${stat.rusting ? ' vertex-rusting' : ''}`;
    return `<circle class="rust-grain${stat.rusting ? ' is-rusting' : ''}" data-index="${index}" cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="11" />
      <circle class="${classes}" data-index="${index}" cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="3.1" />`;
  }).join('');
  const handles = stats.map((stat, index) => {
    const point = pointAt(index, chart.radius * (stat.target / 100));
    return `<circle class="target-handle" data-index="${index}" cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="8" role="slider" tabindex="0" aria-label="${stat.label} target" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${stat.target}" />`;
  }).join('');

  return `<svg class="radar-svg" viewBox="0 0 420 420" role="group" aria-label="Six-axis skill radar. Drag amber handles or focus a handle and use arrow keys to adjust targets.">
    <title>Six-axis skill radar</title>
    <desc class="radar-description">Current skill levels are cyan, goals are dashed amber. ${description}.</desc>
    <defs>
      <linearGradient id="current-fill" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop class="fill-stop fill-stop-a" offset="0%" />
        <stop class="fill-stop fill-stop-b" offset="52%" />
        <stop class="fill-stop fill-stop-c" offset="100%" />
      </linearGradient>
      <linearGradient id="sweep-fill" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#5ad7ff" stop-opacity="0" />
        <stop offset="45%" stop-color="#c7f8ff" />
        <stop offset="100%" stop-color="#5ad7ff" stop-opacity="0" />
      </linearGradient>
      <pattern id="rust-grain" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r=".55" fill="#ffb340" />
        <circle cx="4" cy="3" r=".45" fill="#f27649" />
      </pattern>
      <linearGradient id="activity-gradient" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop class="activity-stop activity-stop-a" offset="0%" />
        <stop class="activity-stop activity-stop-b" offset="50%" />
        <stop class="activity-stop activity-stop-c" offset="100%" />
      </linearGradient>
    </defs>
    <g class="radar-grid">${rings}${spokesAndLabels}</g>
    <polygon class="target-shape" points="${pointsFor(targetValues)}" />
    <polygon class="current-shape" points="${pointsFor(currentValues)}" />
    <polygon class="current-edge-halo" points="${pointsFor(currentValues)}" />
    <polygon class="current-edge" points="${pointsFor(currentValues)}" />
    <polygon class="spring-sweep" pathLength="1000" points="${pointsFor(currentValues)}" />
    <g class="rust-grain-layer">${vertices}</g>
    <g class="target-handles">${handles}</g>
    <circle class="chart-origin" cx="${chart.center}" cy="${chart.center}" r="2.4" />
  </svg>`;
}

function axisRow(stat, index) {
  const marker = stat.confidence ? '<span class="confidence-mark" aria-label="self-reported">◌</span>' : '';
  const circumference = 2 * Math.PI * 11;
  const dashLength = circumference * Math.max(0, Math.min(100, stat.dailyActivity)) / 100;
  const dashGap = circumference - dashLength;
  return `<li class="axis-row${stat.rusting ? ' is-rusting' : ''}" data-index="${index}">
    <span class="axis-name"><i class="axis-bullet" aria-hidden="true"></i>${stat.label}${marker}</span>
    <svg class="daily-ring" viewBox="0 0 28 28" role="img" aria-label="${stat.label}: ${stat.dailyActivity}% of today's activity" style="--ring-delay:${index * -0.7}s">
      <circle class="ring-track" cx="14" cy="14" r="11" />
      <circle class="ring-progress" cx="14" cy="14" r="11" stroke="url(#activity-gradient)" stroke-dasharray="${dashLength.toFixed(2)} ${dashGap.toFixed(2)}" />
      <circle class="ring-flow" cx="14" cy="14" r="11" stroke-dasharray="5 64" />
    </svg>
    <span class="axis-values"><strong>${stat.current}</strong><span class="axis-divider">/</span><span class="target-value">${stat.target}</span></span>
  </li>`;
}

function gapMarkup() {
  return [...stats]
    .sort((a, b) => (b.target - b.current) - (a.target - a.current))
    .slice(0, 3)
    .map((stat) => `<button class="quest-chip" type="button" data-stat="${stat.id}" aria-label="Practice ${stat.label}; current ${stat.current}, target ${stat.target}">
      <span class="quest-chip-name">${stat.label}</span><span class="quest-chip-gap">+${stat.target - stat.current}</span><span class="quest-chip-action">PRACTICE ↗</span>
    </button>`).join('');
}

document.querySelector('#radar').innerHTML = radarMarkup();
document.querySelector('#axis-list').innerHTML = stats.map(axisRow).join('');
document.querySelector('#gap-quests').innerHTML = gapMarkup();
document.querySelector('#axis-count').textContent = String(stats.length).padStart(2, '0');
document.querySelector('#confidence-note').textContent = '◌ Reading is self-reported';
document.querySelector('#overall-score').textContent = String(Math.round(stats.reduce((sum, stat) => sum + stat.current, 0) / stats.length)).padStart(2, '0');
document.querySelector('#updated-at').textContent = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date()).toUpperCase();

const radar = document.querySelector('.radar-svg');
const targetPolygon = radar.querySelector('.target-shape');
const currentPolygon = radar.querySelector('.current-shape');
const currentEdge = radar.querySelector('.current-edge');
const currentHalo = radar.querySelector('.current-edge-halo');
const sweep = radar.querySelector('.spring-sweep');
const currentVertices = [...radar.querySelectorAll('.vertex')];
const grainMarks = [...radar.querySelectorAll('.rust-grain')];
const targetHandles = [...radar.querySelectorAll('.target-handle')];
const axisRows = [...document.querySelectorAll('.axis-row')];
let springFrame = 0;
let lastSpringRender = 0;

function syncAnimationVisibility() {
  const sync = async () => {
    let visible = !document.hidden;
    if (visible && window.__TAURI_INTERNALS__ && navigator.userAgent.includes('Windows')) {
      try {
        visible = await invoke('desktop_is_foreground');
      } catch (error) {
        console.warn('Desktop visibility could not be checked:', error);
      }
    }
    document.documentElement.classList.toggle('animations-paused', !visible);
  };
  sync();
}
document.addEventListener('visibilitychange', syncAnimationVisibility);
syncAnimationVisibility();
window.setInterval(syncAnimationVisibility, 1200);

function updateTarget(index, value) {
  targetValues[index] = Math.round(Math.min(100, Math.max(0, value)));
  stats[index].target = targetValues[index];
  targetPolygon.setAttribute('points', pointsFor(targetValues));
  const point = pointAt(index, chart.radius * targetValues[index] / 100);
  const handle = targetHandles[index];
  handle.setAttribute('cx', point.x.toFixed(2));
  handle.setAttribute('cy', point.y.toFixed(2));
  handle.setAttribute('aria-valuenow', String(targetValues[index]));
  axisRows[index].querySelector('.target-value').textContent = String(targetValues[index]);
  const chip = document.querySelector(`.quest-chip[data-stat="${stats[index].id}"]`);
  if (chip) {
    chip.querySelector('.quest-chip-gap').textContent = `+${Math.max(0, targetValues[index] - currentValues[index])}`;
    chip.setAttribute('aria-label', `Practice ${stats[index].label}; current ${currentValues[index]}, target ${targetValues[index]}`);
  }
}

function moveHandleFromPointer(event, handle, index) {
  const svgPoint = radar.createSVGPoint();
  svgPoint.x = event.clientX;
  svgPoint.y = event.clientY;
  const local = svgPoint.matrixTransform(radar.getScreenCTM().inverse());
  const { angle } = pointAt(index, chart.radius);
  const projection = (local.x - chart.center) * Math.cos(angle) + (local.y - chart.center) * Math.sin(angle);
  updateTarget(index, projection / chart.radius * 100);
}

targetHandles.forEach((handle, index) => {
  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    handle.focus();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('is-dragging');
    moveHandleFromPointer(event, handle, index);
  });
  handle.addEventListener('pointermove', (event) => {
    if (handle.hasPointerCapture(event.pointerId)) moveHandleFromPointer(event, handle, index);
  });
  const endDrag = () => handle.classList.remove('is-dragging');
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);
  handle.addEventListener('keydown', (event) => {
    let next = targetValues[index];
    const step = event.shiftKey ? 5 : 1;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') next += step;
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') next -= step;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 100;
    else return;
    event.preventDefault();
    updateTarget(index, next);
  });
});

function renderCurrent(values) {
  const points = pointsFor(values);
  currentPolygon.setAttribute('points', points);
  currentEdge.setAttribute('points', points);
  currentHalo.setAttribute('points', points);
  sweep.setAttribute('points', points);
  values.forEach((value, index) => {
    const point = pointAt(index, chart.radius * value / 100);
    for (const node of [currentVertices[index], grainMarks[index]]) {
      node.setAttribute('cx', point.x.toFixed(2));
      node.setAttribute('cy', point.y.toFixed(2));
    }
  });
}

function practiceStat(index) {
  const stat = stats[index];
  const start = [...currentValues];
  const end = [...currentValues];
  end[index] = Math.min(100, end[index] + 7);
  stat.current = end[index];
  stat.dailyActivity = Math.min(100, stat.dailyActivity + 3);
  stat.rusting = false;
  axisRows[index].classList.remove('is-rusting');
  currentVertices[index].classList.remove('vertex-rusting');
  grainMarks[index].classList.remove('is-rusting');
  document.querySelector('#overall-score').textContent = String(Math.round(stats.reduce((sum, item) => sum + item.current, 0) / stats.length)).padStart(2, '0');
  document.querySelector('#gap-quests').innerHTML = gapMarkup();
  bindQuestChips();
  const chip = document.querySelector(`.quest-chip[data-stat="${stat.id}"]`);
  chip?.classList.add('is-practicing');
  axisRows[index].querySelector('.axis-values strong').textContent = String(stat.current);
  axisRows[index].querySelector('.daily-ring').setAttribute('aria-label', `${stat.label}: ${stat.dailyActivity}% of today's activity`);

  if (springFrame) cancelAnimationFrame(springFrame);
  if (reduceMotion.matches) {
    currentValues.splice(0, currentValues.length, ...end);
    renderCurrent(end);
    return;
  }
  sweep.classList.remove('is-sweeping');
  void sweep.getBoundingClientRect();
  sweep.classList.add('is-sweeping');
  const started = performance.now();
  const duration = 760;
  const frame = (now) => {
    const progress = Math.min(1, (now - started) / duration);
    if (progress < 1 && now - lastSpringRender < 1000 / 30) {
      springFrame = requestAnimationFrame(frame);
      return;
    }
    lastSpringRender = now;
    const spring = 1 - Math.exp(-7.5 * progress) * Math.cos(11 * progress);
    const eased = progress === 1 ? 1 : spring;
    const values = start.map((value, valueIndex) => value + (end[valueIndex] - value) * eased);
    renderCurrent(values);
    if (progress < 1) springFrame = requestAnimationFrame(frame);
    else {
      currentValues.splice(0, currentValues.length, ...end);
      renderCurrent(end);
      window.setTimeout(() => sweep.classList.remove('is-sweeping'), 900);
    }
  };
  springFrame = requestAnimationFrame(frame);
}

function bindQuestChips() {
  document.querySelectorAll('.quest-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const index = stats.findIndex((stat) => stat.id === chip.dataset.stat);
      practiceStat(index);
    });
  });
}
bindQuestChips();

if (new URLSearchParams(window.location.search).get('motion-demo') === 'spring-sweep') {
  window.setTimeout(() => practiceStat(stats.findIndex((stat) => stat.id === 'language')), 200);
}

const transparencyPreference = window.matchMedia('(prefers-reduced-transparency: reduce)');
if (navigator.userAgent.includes('Windows')) {
  const widgetWindow = getCurrentWindow();
  const syncNativeTransparency = async () => {
    try {
      if (transparencyPreference.matches) await widgetWindow.clearEffects();
      else await widgetWindow.setEffects({ effects: [Effect.Acrylic, Effect.Blur], color: '#cc0a1020' });
    } catch (error) {
      console.warn('Native transparency preference could not be applied:', error);
    }
  };
  syncNativeTransparency();
  transparencyPreference.addEventListener('change', syncNativeTransparency);
}
