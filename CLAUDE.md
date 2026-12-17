# Portfolio — project brief

## Owner
Prithvi Singh Chauhan — freelance full-stack AI developer, New Delhi.

## Goal
A Matrix-themed portfolio that gets Prithvi hired for AI Automation Developer and
full-stack AI roles, and wins freelance clients.

## Signature effect
- Full-screen WebGL Matrix rain in the hero.
- The name is **never drawn as text**. It appears as negative space: the rain skips the
  exact shape of the letters, so the name is carved out of the rain.

## Sections (built later)
Hero, about, projects, tech stack, contact.

## Design rules
- Pure black background, green phosphor glyphs.
- No glow outlines, no cheap neon text.
- Carved letters must stay readable.
- 60fps target.
- Respect `prefers-reduced-motion`.
- Mobile-friendly.

## Accessibility
Carved text always exists in the DOM (visually hidden) for screen readers and SEO.

## Structure
- `frontend/` — the site. Next.js (App Router, TypeScript, Tailwind, `src/`, alias `@/*`),
  npm. Uses three, @react-three/fiber, @react-three/drei.
  Note: this Next.js version may differ from training data — see `frontend/AGENTS.md`
  and read `frontend/node_modules/next/dist/docs/` before using Next.js APIs.
- `backend/` — ignore for now.

## Deploy
Vercel.

## Working style
Small steps. Prithvi reviews each step before the next one starts. Do only the step asked.
Never run browser automation or screenshot tests. Verify with npm run build only. Prithvi checks visuals himself.
