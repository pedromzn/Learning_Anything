import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generatedKit, workspaceManual } from '../../scripts/agent-kit.js'
import { config } from '../config.js'
import { checkToken } from '../security.js'
import { clearSession, installKit, kitStatus, resolveConflict, writeSession } from './kit.js'

const original = { workspace: config.workspaceFolder, separate: config.separateWorkspace }
let workspace: string

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'la-kit-'))
  config.workspaceFolder = workspace
  config.separateWorkspace = true
})

afterEach(() => {
  config.workspaceFolder = original.workspace
  config.separateWorkspace = original.separate
  rmSync(workspace, { recursive: true, force: true })
})

describe('the agent kit in a separate workspace', () => {
  it('installs the manual, the skills, the content guide and the schemas', () => {
    const status = installKit()
    expect(status).toMatchObject({ applies: true, conflicts: [] })
    for (const file of ['AGENTS.md', 'CLAUDE.md', '.claude/skills/create-course/SKILL.md', '.learning/CONTENT.md']) {
      expect(existsSync(path.join(workspace, file))).toBe(true)
    }
    expect(existsSync(path.join(workspace, '.learning', 'schemas', 'syllabus.schema.json'))).toBe(true)
  })

  it('never overwrites a file the person edited: the new version goes next to it', () => {
    installKit()
    const manual = path.join(workspace, 'AGENTS.md')
    writeFileSync(manual, 'my own notes')
    writeFileSync(path.join(workspace, '.learning', 'agent-kit.json'), JSON.stringify({ version: '0', files: {} }))
    expect(installKit().conflicts).toContain('AGENTS.md')
    expect(readFileSync(manual, 'utf8')).toBe('my own notes')
    expect(existsSync(`${manual}.new`)).toBe(true)
    expect(resolveConflict('AGENTS.md', 'keep').conflicts).toEqual([])
    expect(readFileSync(manual, 'utf8')).toBe('my own notes')
  })

  it('never trusts the paths in the manifest (the AI can write it)', () => {
    installKit()
    writeFileSync(
      path.join(workspace, '.learning', 'agent-kit.json'),
      JSON.stringify({ version: '1', files: { '../escape.txt': 'x' }, conflicts: ['../escape.txt'] }),
    )
    expect(kitStatus().conflicts).toEqual([])
    expect(() => resolveConflict('../escape.txt', 'replace')).toThrow(/No such conflict/)
    expect(existsSync(path.join(workspace, '..', 'escape.txt'))).toBe(false)
  })

  it('writes the validator and a session readable only by the person, and clears it on shutdown', () => {
    writeSession(4321)
    const session = path.join(workspace, '.learning', 'session.json')
    expect(JSON.parse(readFileSync(session, 'utf8'))).toMatchObject({ port: 4321, token: checkToken })
    if (process.platform !== 'win32') expect(statSync(session).mode & 0o777).toBe(0o600)
    expect(readFileSync(path.join(workspace, '.learning', 'validate.mjs'), 'utf8')).toMatch(/\/api\/check/)
    clearSession()
    expect(existsSync(path.join(workspace, '.learning', 'session.json'))).toBe(false)
  })

  it('does nothing in the web version, where the repository is the workspace', () => {
    config.separateWorkspace = false
    expect(installKit().applies).toBe(false)
    expect(kitStatus().applies).toBe(false)
    expect(existsSync(path.join(workspace, 'AGENTS.md'))).toBe(false)
  })
})

describe('the generated kit', () => {
  it('is up to date with AGENTS.md, the skills and the content guide', () => {
    for (const [file, content] of generatedKit()) {
      expect(readFileSync(path.join(config.root, 'agent-kit', file), 'utf8'), `agent-kit/${file}`).toBe(content)
    }
  })

  it('tells the workspace AI to validate with the app, never with npm', () => {
    const manual = generatedKit().get('AGENTS.md')!
    expect(manual).toMatch(/node \.learning\/validate\.mjs <slug>/)
    expect(manual).not.toMatch(/npm run|server\/|web\//)
    expect(() => workspaceManual('# no sections')).toThrow(/section 3/)
  })
})
