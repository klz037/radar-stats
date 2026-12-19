## Design rules
Read docs/UI_BRIEF.md before any UI work. Its Invariants are non-negotiable:
dark only, nothing static, futuristic/techy, glass on controls only (not on the radar),
Reduce Motion and Reduce Transparency respected, idle CPU under 3%.

## Apple design skill
Follow .design-rules/SKILL.md and load the relevant .design-rules/references/hig/*.md
files (especially liquid-glass.md, accessibility.md, motion.md, color.md) before
writing or reviewing UI code. Where the brief and the HIG conflict, keep the brief
and report the conflict.

## Workflow
Build in small steps. After each UI change, run the app, take a screenshot, and
compare against section 7 of docs/UI_BRIEF.md. Do not move on until it passes. The stats and connector API websites should be readable code such that any new additions for skills that the user has can be scalably and customizably implemented. 