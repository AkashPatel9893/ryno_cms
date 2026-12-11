<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## Mandatory Checkpoint Logging (`../checkpoint.md`)

Every agent, subagent, or API working in this repository **MUST** maintain shared context in `/Users/akash/Desktop/main/ryno/checkpoint.md` (`../checkpoint.md`):

- **Read first:** Check `../checkpoint.md` before starting work for recent cross-repo context and API/schema updates.
- **Always log your work:** Before finishing, pausing, or handing off, append a new entry (`CP-YYYYMMDD-NNN`) at the bottom of `../checkpoint.md` (summary, files touched, API/contract impact, verification run, handoff notes).
- **Strict append-only — never edit others' work:** Always **add** a new entry at the bottom. **NEVER edit, rewrite, reorder, or delete** any entry not authored by you in the same session (to follow up on or supersede another agent's entry, append a new entry referencing `Follows up on: CP-...`).
- **No secrets or PII** in `../checkpoint.md`.
