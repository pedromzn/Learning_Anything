/**
 * Builds `agent-kit/`: what the desktop app copies into the person's workspace for their AI — the manual
 * (`AGENTS.md`), the course-writing skills and the content guide — from this repository's own files, so there is ONE
 * source for the rules. Only what differs in a workspace is written here: there is no npm and no code there, the AI
 * validates with `node .learning/validate.mjs` (a script the app writes, which asks the running app), and the videos
 * and the optional parts are buttons in the app.
 *
 *   npm run agent-kit            regenerates agent-kit/
 *   npm run agent-kit -- --check fails if agent-kit/ is out of date (part of `verify` and CI)
 *
 * Hand-written files of the kit (not touched here): `agent-kit/CLAUDE.md`, `agent-kit/.cursor/rules/*.mdc` and
 * `agent-kit/VERSION` (bump it whenever the kit changes, so every workspace gets the update).
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { config } from '../server/config.js'

const ROOT = config.root
const KIT = path.join(ROOT, 'agent-kit')

/** The skills a workspace AI needs. `generate-videos` and `setup-machine` are the app's job in the desktop. */
const SKILLS = ['create-course', 'continue-course', 'answer-questions']

/** Repository commands and links → their workspace equivalents. Spaces may be line breaks (wrapped Markdown). */
const REWRITES: Array<[RegExp, string]> = [
  [/\s*\(\[generate-videos skill\]\(\.claude\/skills\/generate-videos\/SKILL\.md\)\)/g, ''],
  [/`npm run course:video` creates them; they are in `\.gitignore`\./g, 'The app creates them.'],
  [/`course:status`/g, '`node .learning/validate.mjs status <slug>`'],
  [/\[docs\/CONTENT\.md\]\(docs\/CONTENT\.md\)/g, '[.learning/CONTENT.md](.learning/CONTENT.md)'],
  [/^Overview: `docs\/FEYNMAN\.md`\.\n\n?/gm, ''],
  [
    /It summarizes the zod schemas in\s+`shared\/course\.ts`, `shared\/video\.ts` and `shared\/feynman\.ts`, which are the source of truth\./g,
    "It summarizes the app's rules, which are the source of truth.",
  ],
  [/\s+in\s+`shared\/\w+\.ts`/g, ' (JSON Schema in `.learning/schemas/`)'],
  [/`?npm run course:validate\s+--\s+<slug>\s+--module\s+(\w+)`?/g, '`node .learning/validate.mjs <slug> --module $1`'],
  [/`?npm run course:validate\s+--\s+<slug>`?/g, '`node .learning/validate.mjs <slug>`'],
  [/`?npm run course:validate`?/g, '`node .learning/validate.mjs`'],
  [/`?npm run course:status\s+--\s+<slug>`?/g, '`node .learning/validate.mjs status <slug>`'],
  [/`npm run course:video(\s+--\s+<slug>(\s+--module\s+\w+)?)?`/g, 'the **Generate videos** button on the course page'],
  [
    /\[docs\/CONTENT\.md\]\(\.\.\/\.\.\/\.\.\/docs\/CONTENT\.md\), or run `npm run course:schemas` and\s+read `docs\/schemas\/\*\.schema\.json`/g,
    '[CONTENT.md](../../../.learning/CONTENT.md), or read `.learning/schemas/*.schema.json`',
  ],
  [/\.\.\/\.\.\/\.\.\/docs\/CONTENT\.md/g, '../../../.learning/CONTENT.md'],
  [/Do not touch `data\/` or the code\./g, 'Do not touch `.learning/` (the app keeps it).'],
]

function rewrite(text: string): string {
  let out = text
  for (const [pattern, replacement] of REWRITES) out = out.replace(pattern, replacement)
  return out
}

// ── the manual ───────────────────────────────────────────────────────────────

const INTRO = `# AGENTS.md — your manual in this folder

You are an AI (Claude Code, Codex, Gemini CLI, Cursor or another) opened in a person's **Learning Anything
workspace**: the folder where their courses live. The Learning Anything desktop app reads these files and shows them;
**you** do the thinking. Read all of this before acting.

This file was copied here by the app (version in \`.learning/agent-kit.json\`). The app keeps it up to date and never
overwrites your or the person's edits without asking.

## 1. What this folder is

**Learning Anything** builds custom courses on any subject. **You** research the subject on the web and **write the
course as JSON files** in \`courses/<slug>/\`. The app shows the path, the lessons, the exercises (graded by the app
itself), the videos, the XP and the certificate, and updates by itself as you write. The app **does not call any AI
API**: the intelligence is yours.

What you write is validated by the app's own rules (the JSON Schemas are in \`.learning/schemas/\`). The schema decides:
if the validator complains, the file is wrong, even if it looks good.`

const FIRST_STEPS = `## 2. What to do first

1. Run \`node .learning/validate.mjs status <slug>\` if a course folder already exists. It tells you what exists, what
   is missing and **the next file to write**. (The app must be open: the validator asks it.)
2. Look for \`requests/<slug>.json\`. If it exists, it is the brief the person filled in with the app's "New course"
   button: read it and start (step 3 below, without asking again what the brief already answers).
3. If there is no request, **talk with the person** to build the brief (section 3).
4. Do not touch \`.learning/\` (the app keeps it). You write in \`courses/\` and, if needed, in \`requests/\`.`

const COMMANDS = `## 6. The commands

There is no \`npm\` here: the app writes a small validator into this folder, which asks the running app.

| Command                                              | What for                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------ |
| \`node .learning/validate.mjs status <slug>\`          | what exists, what is missing, the NEXT file                              |
| \`node .learning/validate.mjs <slug> [--module N]\`    | validates schema and teaching rules; exits with 1 and lists the problems |
| \`node .learning/validate.mjs --all\`                  | validates every course                                                   |

**Golden rule: run \`node .learning/validate.mjs <slug>\` after EACH file you write and fix it until it passes.** Do not
write the whole module and validate at the end. If the validator points at a field, fix only that.`

const VIDEO = `## 10. Video

A video lesson is a script in \`lesson-M.json\`. The video itself is generated by the app, on the person's machine,
with the **Generate videos** button on the course page (local voice, render and HLS). You never run it.
**Generated (do not write by hand):** \`module-N/lesson-M.video/\` and \`module-N/lesson-M.video.json\`.

The optional parts (the voice, Mandy's listener, Ollama, focus mode) are installed from the app's **Settings**. If the
person asks you to fix one of them, tell them where the button is; do not install anything with elevated permissions.`

const PRIVACY = `## 11. Privacy

Nothing leaves the person's machine because of the app: it listens only on \`127.0.0.1\` and there is no telemetry. Do
not put the person's personal data (name, e-mail, company) in the files in \`courses/\`: they may be shared. If the
person gave personal context in the brief, use it only to choose examples, never quote it in the text.`

/** The repository's AGENTS.md, by numbered section (`## 3. The brief…`). */
function sections(markdown: string): Map<number, string> {
  const map = new Map<number, string>()
  const parts = markdown.split(/^(?=## \d+\. )/m)
  for (const part of parts) {
    const m = /^## (\d+)\. /.exec(part)
    if (m) map.set(Number(m[1]), part.trimEnd())
  }
  return map
}

export function workspaceManual(repositoryManual: string): string {
  const s = sections(repositoryManual)
  const need = (n: number) => {
    const part = s.get(n)
    if (!part) throw new Error(`AGENTS.md has no section ${n}: update scripts/agent-kit.ts.`)
    return rewrite(part)
  }
  // shared word for word: the brief, the flow, the layout, the content rules, continuing and answering
  const body = [
    INTRO,
    FIRST_STEPS,
    need(3),
    need(4),
    need(5),
    COMMANDS,
    need(7),
    need(8),
    need(9),
    VIDEO,
    PRIVACY,
  ].join('\n\n')
  return `${body}\n`
}

// ── the files ────────────────────────────────────────────────────────────────

function filesIn(folder: string, prefix = ''): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((e) => {
    const relative = prefix ? `${prefix}/${e.name}` : e.name
    return e.isDirectory() ? filesIn(path.join(folder, e.name), relative) : e.isFile() ? [relative] : []
  })
}

/** Every generated file of the kit: path relative to `agent-kit/` → content. */
export function generatedKit(): Map<string, string> {
  const out = new Map<string, string>()
  out.set('AGENTS.md', workspaceManual(readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8')))
  for (const skill of SKILLS) {
    const folder = path.join(ROOT, '.claude', 'skills', skill)
    for (const file of filesIn(folder)) {
      out.set(`.claude/skills/${skill}/${file}`, rewrite(readFileSync(path.join(folder, file), 'utf8')))
    }
  }
  const guide = readFileSync(path.join(ROOT, 'docs', 'CONTENT.md'), 'utf8')
    .replace(
      /For the \*\*official JSON\s+Schema\*\* of each file:\s+```bash\s+npm run course:schemas[^\n]*\n```/,
      'The **official JSON Schema** of each file is in `.learning/schemas/`.',
    )
    .replace(/\[`AGENTS\.md`\]\(\.\.\/AGENTS\.md\)/g, '[`AGENTS.md`](../AGENTS.md)')
    .replace(/\(\.\.\/\.claude\//g, '(../.claude/')
    .replace(/Generated by `npm run course:video`\./g, 'Generated by the app (**Generate videos**).')
  out.set('.learning/CONTENT.md', rewrite(guide))
  for (const [file, content] of out) {
    if (/npm run|npx /.test(content)) throw new Error(`agent-kit/${file} still mentions npm: add a rewrite.`)
  }
  return out
}

function main(): number {
  const check = process.argv.includes('--check')
  let stale = 0
  for (const [file, content] of generatedKit()) {
    const target = path.join(KIT, file)
    const current = existsSync(target) ? readFileSync(target, 'utf8') : null
    if (current === content) continue
    if (check) {
      console.error(`agent-kit/${file} is out of date`)
      stale++
    } else {
      mkdirSync(path.dirname(target), { recursive: true })
      writeFileSync(target, content)
      console.log(`agent-kit/${file}`)
    }
  }
  if (check && stale) console.error('Run `npm run agent-kit` (and bump agent-kit/VERSION).')
  return check && stale ? 1 : 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) process.exit(main())
