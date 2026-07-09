# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — start the Vite dev server with HMR
- `npm run build` — type-check (`tsc -b`) then build for production (`vite build`)
- `npm run preview` — preview the production build locally
- `npm run lint` — run Oxlint

There is no test suite configured in this project.

## Architecture

React 19 + TypeScript app scaffolded with Vite 8, using the SWC-free `@vitejs/plugin-react` (Oxc-based).

- `src/main.tsx` — entry point, mounts `<App />` into `#root` in `index.html`
- `src/App.tsx` — currently the sole top-level component; the codebase has no routing or state-management library set up yet
- `src/index.css` — global styles: CSS custom properties (design tokens for colors, fonts) under `:root`, with a `prefers-color-scheme: dark` override block; also imports Tailwind CSS (`@import 'tailwindcss'`)
- `src/App.css` — component-level styles for `App.tsx`
- Tailwind CSS v4 is wired in via the `@tailwindcss/vite` plugin in `vite.config.ts` — no `tailwind.config.js` or PostCSS config is needed for this setup; utility classes work directly in `.tsx` files
- Zod (v4) is available for runtime validation and type inference (`z.infer<typeof Schema>`) — use it at data boundaries (API responses, form input, env vars) rather than trusting `as` casts

### Linting

Oxlint is configured in `.oxlintrc.json` with `react`, `typescript`, and `oxc` plugins, and enforces `react/rules-of-hooks` as an error. Type-aware lint rules are not currently enabled (would require `oxlint-tsgolint`).

### TypeScript

Project uses TypeScript project references (`tsconfig.json` -> `tsconfig.app.json` + `tsconfig.node.json`). `tsconfig.app.json` targets `es2023`, uses bundler module resolution, and has `noUnusedLocals`/`noUnusedParameters` enabled.
