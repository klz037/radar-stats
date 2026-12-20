import { Effect, getCurrentWindow } from '@tauri-apps/api/window';

const stats = [
  { id: 'blitz', label: 'Blitz', current: 78, target: 91, dailyActivity: 64 },
  { id: 'tactics', label: 'Tactics', current: 57, target: 84, dailyActivity: 82 },
  { id: 'problem-solving', label: 'Problem solving', current: 68, target: 86, dailyActivity: 41 },
  { id: 'language', label: 'Language', current: 43, target: 77, dailyActivity: 53 },
  { id: 'fitness', label: 'Fitness', current: 74, target: 89, dailyActivity: 72 },
  { id: 'reading', label: 'Reading', current: 62, target: 82, dailyActivity: 28, confidence: 'self-reported' },
];

const chart = { center: 210, radius: 126, labelRadius: 172, rings: [0.2, 0.4, 0.6, 0.8, 1] };

function pointAt(index, radius) {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / stats.length;
  return {
    x: chart.center + Math.cos(angle) * radius,
    y: chart.center + Math.sin(angle) * radius,
    angle,
  };
}

function polygonPoints(values) {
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

  return `
    <line class="axis-spoke" x1="${chart.center}" y1="${chart.center}" x2="${point.x.toFixed(2)}" y2="${point.y.toFixed(2)}" />
    <text class="axis-label" x="${label.x.toFixed(2)}" y="${labelY.toFixed(2)}" text-anchor="${anchor}">${stat.label.toUpperCase()}</text>`;
}

function radarMarkup() {
  const spokesAndLabels = stats.map(axisMarkup).join('');
  const rings = chart.rings.map((scale, index) => {
    const values = stats.map(() => scale * 100);
    return `<polygon class="grid-ring ring-${index + 1}" points="${polygonPoints(values)}" />`;
  }).join('');
  const targetPoints = polygonPoints(stats.map((stat) => stat.target));
  const currentPoints = polygonPoints(stats.map((stat) => stat.current));
  const vertices = stats.map((stat, index) => {
    const point = pointAt(index, chart.radius * (stat.current / 100));
    return `<circle class="vertex vertex-${index + 1}" cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="3.1" />`;
  }).join('');
  const description = stats.map((stat) => `${stat.label} ${stat.current} of 100; target ${stat.target}`).join('. ');

  return `<svg class="radar-svg" viewBox="0 0 420 420" role="img" aria-labelledby="radar-title radar-description">
    <title id="radar-title">Six-axis skill radar</title>
    <desc id="radar-description">Current skill levels are cyan, goals are dashed amber. ${description}.</desc>
    <defs>
      <linearGradient id="current-fill" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop class="fill-stop fill-stop-a" offset="0%" />
        <stop class="fill-stop fill-stop-b" offset="52%" />
        <stop class="fill-stop fill-stop-c" offset="100%" />
      </linearGradient>
    </defs>
    <g class="radar-grid">${rings}${spokesAndLabels}</g>
    <polygon class="target-shape" points="${targetPoints}" />
    <polygon class="current-shape" points="${currentPoints}" />
    <polygon class="current-edge-halo" points="${currentPoints}" />
    <polygon class="current-edge" points="${currentPoints}" />
    <g class="vertices">${vertices}</g>
    <circle class="chart-origin" cx="${chart.center}" cy="${chart.center}" r="2.4" />
  </svg>`;
}

function axisRow(stat, index) {
  const marker = stat.confidence ? '<span class="confidence-mark" aria-label="self-reported">◌</span>' : '';
  const circumference = 2 * Math.PI * 11;
  const dashLength = circumference * Math.max(0, Math.min(100, stat.dailyActivity)) / 100;
  const dashGap = circumference - dashLength;
  const ring = `<svg class="daily-ring" viewBox="0 0 28 28" role="img" aria-label="${stat.label}: ${stat.dailyActivity}% of today's activity" style="--ring-delay:${index * -0.7}s">
    <defs>
      <linearGradient id="activity-${stat.id}" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop class="activity-stop activity-stop-a" offset="0%" />
        <stop class="activity-stop activity-stop-b" offset="50%" />
        <stop class="activity-stop activity-stop-c" offset="100%" />
      </linearGradient>
    </defs>
    <circle class="ring-track" cx="14" cy="14" r="11" />
    <circle class="ring-progress" cx="14" cy="14" r="11" stroke="url(#activity-${stat.id})" stroke-dasharray="${dashLength.toFixed(2)} ${dashGap.toFixed(2)}" />
    <circle class="ring-flow" cx="14" cy="14" r="11" stroke-dasharray="5 64" />
  </svg>`;
  return `<li class="axis-row" style="--axis-index:${index}">
    <span class="axis-name"><i class="axis-bullet" aria-hidden="true"></i>${stat.label}${marker}</span>
    ${ring}
    <span class="axis-values"><strong>${stat.current}</strong><span class="axis-divider">/</span><span>${stat.target}</span></span>
  </li>`;
}

document.querySelector('#radar').innerHTML = radarMarkup();
document.querySelector('#axis-list').innerHTML = stats.map(axisRow).join('');
document.querySelector('#axis-count').textContent = String(stats.length).padStart(2, '0');
const selfReported = stats.filter((stat) => stat.confidence === 'self-reported').map((stat) => stat.label);
document.querySelector('#confidence-note').textContent = selfReported.length
  ? `◌ ${selfReported.join(', ')} ${selfReported.length === 1 ? 'is' : 'are'} self-reported`
  : '';
document.querySelector('#overall-score').textContent = String(Math.round(stats.reduce((sum, stat) => sum + stat.current, 0) / stats.length)).padStart(2, '0');
document.querySelector('#updated-at').textContent = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date()).toUpperCase();

const transparencyPreference = window.matchMedia('(prefers-reduced-transparency: reduce)');
if (navigator.userAgent.includes('Windows')) {
  const widgetWindow = getCurrentWindow();
  const syncNativeTransparency = async () => {
    try {
      if (transparencyPreference.matches) {
        await widgetWindow.clearEffects();
      } else {
        await widgetWindow.setEffects({ effects: [Effect.Acrylic, Effect.Blur], color: '#cc0a1020' });
      }
    } catch (error) {
      console.warn('Native transparency preference could not be applied:', error);
    }
  };
  syncNativeTransparency();
  transparencyPreference.addEventListener('change', syncNativeTransparency);
}
