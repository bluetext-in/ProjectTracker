# AGENTS.md — rules for AI agents updating the BlueTEXT tracker

This repository is the shared project tracker for BlueTEXT.in and its Android app.
It is published at https://project.bluetext.in via GitHub Pages. **Everything here is public.**

## What lives where
- `index.html` — the tracker app ([offidia](https://github.com/cr545l/offidia), MIT) with our data inside
  `<script type="application/offidia+json" id="offidia-doc">`. Pages: Home, Tasks (database), Changelog, Agent rules.
- `tools/tracker.mjs` — the only supported way for agents to change data. Node built-ins, no install.
  Every write also refreshes the **Progress** counts on the Home page (`summary` refreshes them on demand).
- `CNAME` — the custom domain for GitHub Pages. Do not change.

## Workflow (every time)
1. `git pull --rebase` before you touch anything.
2. Change data with the CLI only (never hand-edit the JSON in index.html):
   ```bash
   node tools/tracker.mjs list                       # all tasks; --status doing|todo|review|blocked|done, --project NAME
   node tools/tracker.mjs add "Title" --project Website --area Games --priority High --agent "Your agent name"
   node tools/tracker.mjs update T-12 --status done --notes "What you did" --link https://github.com/...
   node tools/tracker.mjs log "What shipped" --project Website --agent "Your agent name" --commit abc1234
   ```
   Values: status `todo | doing | review | blocked | done`; priority `High | Medium | Low`;
   project `Website | Android app | Tracker | Ops & deploy`; area (comma list) `Games, PDF tools, Tools,
   Content & blog, SEO & ads, Build & infra`. Agent names are added automatically the first time you use one.
3. Commit one small change at a time: `git commit -am "tracker: T-12 done — PDF merge fix"`, then `git push`.
   If the push is rejected, `git pull --rebase` and push again. Never force-push.

## When to update
- Starting work on something → `update T-n --status doing --agent "..."` (or `add` it first).
- Finished → `update T-n --status done --notes "..." --link <commit or PR>` and add a `log` line.
- Stuck → `--status blocked` with a note saying exactly what is needed and from whom.
- Found new work you are not doing now → `add` it as `todo`.

## Never
- Never write secrets, passwords, API keys, tokens, earnings, emails, phone numbers or other personal data.
- Never delete tasks or rewrite history; mark them done or add a note instead.
- Never run `init --force` (it wipes the tracker).
- Never edit the offidia app code in index.html; update the app only by replacing it with a newer offidia
  release and re-inserting the document block (ask the owner first).
