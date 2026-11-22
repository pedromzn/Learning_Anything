# Learning Anything as a desktop app

Plan of 2026-11-22. Goal: the same mechanics as [Find Dreams](https://github.com/pedromzn/Find_Dreams) — a desktop app
(Windows, macOS, Linux) people download from GitHub Releases, which updates itself, starts **their own AI** to write the
courses, and keeps everything on their machine. The web version (`npm run dev`, the repository as the workspace) stays
as it is today, for contributors and testers.

## 1. What changes for each audience

| Audience                   | Today                                               | After                                                                                                         |
| -------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Someone who wants to learn | clone, `npm install`, open an AI in the repository  | download the installer; the app creates `~/Documents/Learning Anything`, starts their AI and shows the course |
| A contributor or tester    | the same                                            | the same: clone, `npm run dev`, the repository is the workspace (`courses/`, `requests/`, `data/`)            |
| The person's AI            | reads the repository's `AGENTS.md`, runs `npm` CLIs | desktop: reads the workspace's `AGENTS.md`, validates with `node .learning/validate.mjs`; web: unchanged      |

## 2. Design (copied from Find Dreams wherever it already solves it)

- **Paths in one place** (`server/config.ts`): `LA_WORKSPACE` (courses and requests), `LA_DATA` (progress, voice,
  focus models, cache), `LA_RESOURCES` (voice workers, render, agent kit). Defaults keep today's layout, so the web
  version does not change.
- **A locked local API**: per-launch session token on every `/api` route and a Host/Origin check (Find Dreams'
  `security.ts`). Needed once a desktop app serves the page; good for the web version too.
- **The agent kit**: on start, the desktop app writes into the workspace the AI's manual (`AGENTS.md`, the
  course-writing part of today's file), the skills (`create-course`, `continue-course`, `answer-questions`), the content
  guide and the JSON Schemas, plus `.learning/validate.mjs` — a dependency-free script that asks the running app to
  validate (the same rules as `course:validate`). Edits the person makes are never overwritten without asking.
- **Your AI through ACP**: Find Dreams' ACP client, agent registry (Claude Code, Codex, Gemini CLI, Kimi, OpenCode,
  Copilot) and runner. "New course" and "write module N" run with the connected agent, streaming in the app; without an
  agent, the copy-the-prompt flow stays.
- **Desktop shell**: Electron main (random port, token, CSP, one instance, external links in the browser, microphone
  and camera only for the app's origin), preload, keychain for API keys, workspace in Settings, auto-update from GitHub
  Releases (Windows and Linux; macOS notifies until the app is signed), electron-builder, a release workflow that builds
  the three installers from a tag.
- **Optional parts installed from the app** (there is no `npm` in the desktop): the voice (Kokoro), the listener
  (Whisper) and the focus models, each with a button; Ollama stays the person's own install.
- **Videos**: the Remotion render runs as a compiled child process with Electron as Node; the headless browser and
  ffmpeg come on demand into the data folder. Until a video is rendered, the lesson shows its script slides (as today).
- **Community**: unchanged (catalog from GitHub, publishing through the person's `gh`), with the shell PATH lookup the
  desktop needs to find `gh`.
- **The new logo** (the moss-haired elf) as the app icon, the favicon, the in-app brand and the README.

## 3. Phases

Each phase ends with `npm run verify` green and one commit.

1. **Paths and the locked API** — `config.ts` with the three roots; session token and Host/Origin; the web page gets
   the token like Find Dreams.
2. **The agent kit and the validator** — `agent-kit/` (manual + skills generated from the repository's, with the
   desktop commands), installer with hashes and conflicts, `.learning/validate.mjs`, the validate/status API.
3. **ACP** — client, registry, runner, routes; "Your AI" screen; "New course" and "write module N" run with the agent.
4. **Desktop** — `desktop/`, compiled main and preload, electron-builder, icons, keychain, updater, first run, sample
   courses offered in an empty workspace; in-app installs for voice, listener and focus models.
5. **Videos in the desktop** — compiled render, browser and ffmpeg on demand.
6. **Release and docs** — release workflow with the three installers, README with download buttons and screenshots,
   `AGENTS.md` split (developers vs. the person's AI), CONTRIBUTING, PRIVACY, SECURITY, architecture notes.
