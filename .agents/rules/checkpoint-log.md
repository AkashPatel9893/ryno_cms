---
trigger: always_on
description: Mandatory append-only checkpoint logging to ./checkpoint.md for all agents, subagents, and APIs working in ryno_cms.
---

# Mandatory Checkpoint Logging Rule (`ryno_cms/checkpoint.md`)

**Applies to:** Every AI agent, subagent, automation, script, or API working in `ryno_cms`.

## Non-Negotiable Rules

1. **Read `./checkpoint.md` before starting work:**
   - Always check `./checkpoint.md` (especially the most recent entries) before modifying code, admin pages, or backend API integrations so you have full repo context.
2. **Always log your work in `./checkpoint.md`:**
   - Before completing any task, handing off, or stopping (even for audits, investigations, bug fixes, UI/API changes, or partial/blocked work), you **MUST** append a structured entry to `./checkpoint.md` using the Entry Template at the top of that file (Timestamp, Agent/API/Author, Branch, Status, Work Summary, Files Touched, API/Contract Impact, Verification Run, Open Blockers/Handoff Notes).
3. **STRICT APPEND-ONLY — NEVER EDIT ANOTHER AGENT'S ENTRY:**
   - **Always append** a new entry (`CP-YYYYMMDD-NNN`) at the **bottom** of `./checkpoint.md`.
   - **NEVER edit, rewrite, delete, reformat, or reorder** any existing entry that you did not author yourself.
   - You may only update an entry if **you authored that exact entry in the same run/session** (for example, changing your own `IN_PROGRESS` status to `DONE`).
   - If you are fixing, continuing, or superseding work from an earlier entry written by another agent or API, **append a new entry** and reference it via `Follows up on: CP-...`.
4. **Never log secrets or PII:**
   - Do not put admin tokens, passwords, API keys, OTPs, or personal customer/driver data in `./checkpoint.md`.
