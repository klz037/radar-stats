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

Mandarin idiom transcription is not trackable and is out of scope. Six axes means a hexagon.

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
┌──────────────────────────────────────────┐
│  glass bar: date · overall balance · ⚙   │
├─────────────────────┬────────────────────┤
│                     │ Gap quests (top 3) │
│   HEXAGON RADAR     │ glass chips        │
│   (hero, no glass)  ├────────────────────┤
│                     │ Axis list + rings  │
└─────────────────────┴────────────────────┘

Widget is frameless, transparent, sits on the desktop layer below normal windows, and has a compact mode (radar only). [DECIDE] size and corner. Verify that your shell (Tauri or Electron) supports desktop-level placement and OS vibrancy on your platform before building on it.

7. Proof (acceptance criteria Codex must satisfy)
grep finds no light-mode media query and no light theme token.
No flat single-color progress fill exists in the codebase; every fill uses an animated gradient or shader.
With Reduce Motion enabled, a screenshot sequence shows no movement beyond color drift.
Contrast of body text on glass measured at 4.5:1 or higher.
Idle CPU under 3% for 60 seconds, measured and reported.
Radar redraws correctly when one stat changes, with the spring animation visible in a recorded clip or frame sequence.
Codex attaches before/after screenshots to every UI change.