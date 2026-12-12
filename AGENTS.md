<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Mandatory Checkpoint Logging (`./checkpoint.md`)

Every agent, subagent, or API working in this repository **MUST** maintain repo context in [checkpoint.md](./checkpoint.md):

- **Read first:** Check `./checkpoint.md` before starting work for recent `ryno_cms` context, admin UI changes, and backend API wiring.
- **Always log your work:** Before finishing, pausing, or handing off, append a new entry (`CP-YYYYMMDD-NNN`) at the bottom of `./checkpoint.md` (summary, files touched, API/contract impact, verification run, handoff notes).
- **Strict append-only — never edit others' work:** Always **add** a new entry at the bottom. **NEVER edit, rewrite, reorder, or delete** any entry not authored by you in the same session (to follow up on or supersede another agent's entry, append a new entry referencing `Follows up on: CP-...`).
- **No secrets or PII** in `./checkpoint.md`.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
