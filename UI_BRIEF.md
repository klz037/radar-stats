1. Intent (what it is, in plain words)

A desktop-homescreen widget that shows a person's real skill levels as a glowing radar shape. It feels like a heads-up display from a sci-fi game: dark, glassy, alive. It is glanceable: you look at your desktop and know in two seconds which skill is lagging. It is not an app you open, it is a surface that is always there.

Reference feelings: Solo Leveling status window, a spacecraft instrument panel, Apple Liquid Glass. [DECIDE] attach 3 to 5 screenshots to your first prompt and name what you like in each ("the glow on the edges", "the thin type").

2. Invariants (rules that never bend)
Dark only. No light mode, no light theme tokens, no prefers-color-scheme: light branch.
Nothing static. Every fill, bar, ring and background must be animated or react to data. No flat solid-color progress bars. A fill is a moving gradient, flowing particles, or a shader, never one color.
Futuristic and techy. Thin precise lines, glow, depth, tabular numerals, restrained color.
Glass on the control layer only. Liquid Glass belongs to chrome (panels, chips, buttons). The radar itself is content and is not glass. Do not stack glass on glass or over-tint it.
Accessibility floor (Apple HIG). Text contrast at least 4.5:1 on glass. Respect Reduce Motion and Reduce Transparency (see section 5). Keyboard reachable.
Verifiable data only. No proof-based logging. Each stat comes from an API or a clearly separate self-input (reading only).
Cheap to leave running. Under 3% CPU idle, animation capped at 30 fps, paused when the window is hidden or the machine is on battery saver.
3. Stats (the axes)
Axis	Source	Cadence	Notes
Blitz	chess.com blitz rating	per game	public read-only API
Tactics	ChessTempo rating	per session	check whether any API exists, else this is a spike
Problem solving	LeetCode, 1 problem/day	daily	unofficial endpoints, expect breakage
Language	Duolingo	daily	unofficial, expect breakage
Fitness	Apple Health / calisthenics goals	daily	iPhone-only data, needs a phone companion to sync
Reading	self-input, longer window (weekly or monthly)	slow	the one self-reported axis, shown with a lower-confidence marker
Six axes means a hexagon.

Scoring: each stat is measured between your own baseline and your goal (0 to 100), moves slowly, and rusts toward 60% of its peak when idle. A separate fast ring per axis shows today's activity.

4. Tokens

Dark only. [DECIDE] hues.

--void: #04060c base
--deep: #0a1020 panels behind glass
--cyan: #5ad7ff current shape
--violet: #8b7bff secondary glow
--amber: #ffb340 target shape
--text: #f2f6ff, --muted: #8d98b0
Type: SF Pro (system) for UI, tabular numerals for all numbers. One size scale: 11 / 13 / 15 / 20 / 34. Light weights for big numbers, semibold for labels.
Glass: blur 24 to 40px, 8 to 14% white fill, 1px inner highlight on the top edge, soft outer glow. Real vibrancy (OS-level) if the shell supports it.
Radius: 22px panels, 12px controls, full for chips. Not one radius on everything.
5. Behaviors (motion spec)
Ambient field: the background is a slow gradient mesh or shader (aurora/flow field), always drifting. Subtle, never distracting.
Radar shape: the current polygon has a gently pulsing edge glow (6 to 9 s cycle) and tiny vertex shimmer. On data change it springs to the new shape over about 700 ms, with a bright sweep along the edge.
Target shape: dashed amber outline with a slowly traveling dash. Drag handles pulse softly when hovered.
Rings: each daily ring fills with a flowing gradient, and gets a spark burst on completion.
Rust: when a stat decays, its vertex dims and gets a faint noise/grain, then recovers with a light flash when you practice again.
Numbers: count up smoothly, never snap.
Reduce Motion on: remove all travel, sweeps, sparks and parallax. Keep only a very slow color drift under 0.1 Hz so it never looks frozen.
Reduce Transparency on: glass becomes opaque deep panels with a visible border.
Perf guard: all of the above stops when the window is occluded.
6. Layout (desktop widget)

┌──────────────────────────────────────┐
│  21:47                    MON · DEC 21│   clock + date, monospace
│  ▔▔▔▔▔▔▔▔▔▔▔▔ seconds line ▔▔▔▔▔▔▔▔▔▔ │   thin flowing bar
│            (o)BLITZ                  │
│      (o)READING     (o)TACTICS       │   rim rings: value always visible
│            RADAR (N-gon)             │   shape + dashed target
│   (o)FITNESS     (o)PROBLEM          │   overall score in the center
│            (o)LANGUAGE               │
│  HOVER A NODE · CLICK TO PIN         │   fades after first use
└──────────────────────────────────────┘
Glance layer (no interaction, must work in 2 seconds): clock and date, current shape, dashed target shape, one ring with value per axis, overall score in the center.
Depth layer (hover, focus or tap): a glass detail card with axis name, source, score / target, 14-day sparkline, raw value, gap (or rust status), and sync time (or a stale marker).

Hover behavior

Hit areas are wedges of 360 / N degrees per axis, not small dots (Fitts's law). Every point of the radar belongs to exactly one wedge. The active wedge glows faintly.
Card placement is a fixed rule, never adaptive. The card opens right at the active node, outward from it. For an axis at angle θ (0° is straight up, clockwise), let h = sin θ. If |h| > 0.3 the card sits beside the node on its outward side (right if h > 0, left if h < 0), vertically centered on the node. Otherwise it sits above the node (axis points up) or below it (axis points down). The position is a pure function of axis index, N and widget size: the same axis always opens in the same place, and nothing about the mouse, other cards or other elements changes it. The one allowed adjustment is clamping the card inside the glass so it never leaves the widget, because the window is small; this clamp is also deterministic per axis. A dashed leader line joins node to ring.
The rim rings are drawn in a layer above the card, so the active ring stays visible on top of the glass, and its name label hands over to the card (the card carries the name). The overall score stays visible.
Non-active axes dim to about 40% (focus plus context).
220 ms close delay (hysteresis) so crossing gaps does not flicker. Click or Enter pins the card, Escape releases it.
Moving between axes glides the card to the new position rather than cutting.
Keyboard: axes are focusable and focus opens the card. Touch: tap opens it.
Never hover-only: every value in the card must also be reachable by focus or tap.

Widget is frameless, transparent, sits on the desktop layer below normal windows, and has a compact mode (radar only). [DECIDE] size and corner. Verify that your shell (Tauri or Electron) supports desktop-level placement and OS vibrancy on your platform before building on it.

Look

Monospace everywhere. Tabular numerals. Clock in weight 300, overall score in weight 200.
Rim rings keep the existing animated look: gradient arc grows on load, a bright shimmer travels along the filled arc, staggered per axis.
Ambient motion that never stops (still bound by Reduce Motion): polygon edge breathing glow (7 s), target dashes traveling, a slow light sweep across the glass, seconds bar flowing, sparkline drawing on card open.
Compact mode: radar and rings only, no clock.

Size

Default size is about 1/16 of the primary display's area, roughly square, but agent has freedom to modify based on typography design principles. Computed at first launch and fixed afterwards, with no resize handles.
Layout is computed in the widget's own logical pixels, not by scaling one fixed drawing. Scaling the prototype down to 360 px would shrink its text to unreadable sizes. No text below 10 logical px.
Rim labels use shortLabel, because full names do not fit at this size. The full name appears in the detail card.

Widget window should be draggable.

Use Radar widget_ hover concepts.html prototype as reference for how hover on stats should look.

7. Proof (acceptance criteria Codex must satisfy)
grep finds no light-mode media query and no light theme token.
No flat single-color progress fill exists in the codebase; every fill uses an animated gradient or shader.
With Reduce Motion enabled, a screenshot sequence shows no movement beyond color drift.
Contrast of body text on glass measured at 4.5:1 or higher.
Idle CPU under 3% for 60 seconds, measured and reported.
Radar redraws correctly when one stat changes, with the spring animation visible in a recorded clip or frame sequence.
Codex attaches before/after screenshots to every UI change.