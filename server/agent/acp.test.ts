import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { config } from '../config.js'
import { AgentSession, insideWorkspace, type AgentEvent } from './acp.js'
import { promptFor } from './prompts.js'
import { AGENTS, detectAll } from './registry.js'
import { answerPermission, cancelRun, getRun, startRun, testAgent, type Run } from './runner.js'
import { setShellPathForTests, which } from './shellPath.js'

const FAKE = path.join(config.root, 'test', 'fixtures', 'fake-acp-agent.mjs')
const launch = { command: process.execPath, args: [FAKE] }
const original = { workspace: config.workspaceFolder, data: config.dataFolder }
let workspace: string

beforeAll(() => {
  config.dataFolder = mkdtempSync(path.join(tmpdir(), 'la-acp-data-'))
  setShellPathForTests(path.dirname(process.execPath))
  AGENTS.push({
    id: 'fake',
    name: 'Fake',
    detect: path.basename(process.execPath),
    command: 'node',
    args: [FAKE],
    install: '',
    login: '',
  })
})

afterAll(() => {
  AGENTS.splice(
    AGENTS.findIndex((a) => a.id === 'fake'),
    1,
  )
  setShellPathForTests(null)
  rmSync(config.dataFolder, { recursive: true, force: true })
  config.workspaceFolder = original.workspace
  config.dataFolder = original.data
})

beforeEach(() => {
  // Windows keeps a folder locked for a moment after the fake agent (whose cwd it was) exits: retry the removal
  if (workspace) rmSync(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  workspace = mkdtempSync(path.join(tmpdir(), 'la-acp-'))
  config.workspaceFolder = workspace
})

async function until<T>(f: () => T | undefined | null | false, ms = 10_000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const v = f()
    if (v) return v
    if (Date.now() > end) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 25))
  }
}

const TASK = { kind: 'create', slug: 'russo-basico', language: 'en' } as const

describe('the ACP client against a real subprocess', () => {
  it('prompts, streams text and tool calls, asks permission and writes inside the workspace only', async () => {
    const events: AgentEvent[] = []
    let session!: AgentSession
    session = new AgentSession(launch, process.env, (e) => {
      events.push(e)
      if (e.kind === 'permission') session.answerPermission(e.id, 'yes')
    })
    await session.start()
    expect(await session.prompt('Write module 2')).toBe('end_turn')
    session.close()
    const text = events.filter((e) => e.kind === 'text').map((e) => (e as { text: string }).text)
    expect(text.join('')).toBe('Working on it. Done.')
    expect(readFileSync(path.join(workspace, 'fake-agent-was-here.md'), 'utf8')).toMatch(/Write module 2/)
    // the fake tried to write ../escape.md: refused
    expect(existsSync(path.join(workspace, '..', 'escape.md'))).toBe(false)
  })

  it('a refused permission means nothing is written', async () => {
    let session!: AgentSession
    session = new AgentSession(
      launch,
      process.env,
      (e) => e.kind === 'permission' && session.answerPermission(e.id, null),
    )
    await session.start()
    await session.prompt('x')
    session.close()
    expect(existsSync(path.join(workspace, 'fake-agent-was-here.md'))).toBe(false)
  })

  it('a crashing agent fails with its stderr, not a hang', async () => {
    const session = new AgentSession(launch, { ...process.env, FAKE_AGENT_MODE: 'crash' }, () => undefined)
    await expect(session.start()).rejects.toThrow(/crashing on purpose/)
    session.close()
  })

  it('the file guard: only inside the workspace, never .learning', () => {
    expect(insideWorkspace('courses/x/brief.json')).toBe(path.join(realpathSync(workspace), 'courses/x/brief.json'))
    expect(() => insideWorkspace('../outside.txt')).toThrow()
    expect(() => insideWorkspace('/etc/passwd')).toThrow()
    expect(() => insideWorkspace('.learning/session.json')).toThrow()
    // the same folder on macOS and Windows
    expect(() => insideWorkspace('.LEARNING/session.json')).toThrow()
  })

  // creating a symlink needs admin rights (or developer mode) on Windows
  it.skipIf(process.platform === 'win32')(
    'the file guard follows links: a symlink inside the workspace cannot lead outside it',
    () => {
      const outside = mkdtempSync(path.join(tmpdir(), 'la-outside-'))
      try {
        symlinkSync(outside, path.join(workspace, 'escape'), 'dir')
        expect(() => insideWorkspace('escape/file.txt')).toThrow()
      } finally {
        rmSync(outside, { recursive: true, force: true })
      }
    },
  )
})

describe('runs', () => {
  it('a task runs end to end with the agent, with the permission answered from the page', async () => {
    const run = await startRun(TASK, 'fake')
    const pending = await until(() => getRun(run.id).permissions[0])
    answerPermission(run.id, pending.id, 'yes')
    const finished = await until(() => (['done', 'failed'].includes(getRun(run.id).status) ? getRun(run.id) : null))
    expect(finished).toMatchObject<Partial<Run>>({ status: 'done', error: null })
    expect(readFileSync(path.join(workspace, 'fake-agent-was-here.md'), 'utf8')).toMatch(/requests\/russo-basico\.json/)
  })

  it('a run can be cancelled', async () => {
    process.env.FAKE_AGENT_MODE = 'slow'
    try {
      const run = await startRun({ ...TASK, slug: 'cpp-basico' }, 'fake')
      await until(() => getRun(run.id).status === 'running')
      await cancelRun(run.id)
      expect(getRun(run.id).status).toBe('cancelled')
    } finally {
      delete process.env.FAKE_AGENT_MODE
    }
  })

  it('the connection test passes only on the word OK', async () => {
    expect(await testAgent('fake')).toMatchObject({ ok: true, answer: 'OK', error: null })
    process.env.FAKE_AGENT_MODE = 'error-text'
    try {
      expect((await testAgent('fake')).ok).toBe(false)
    } finally {
      delete process.env.FAKE_AGENT_MODE
    }
  })

  it('detection finds what is on the PATH and reports the rest as missing', async () => {
    expect(await which(path.basename(process.execPath))).toBe(process.execPath)
    const agents = await detectAll(() => false)
    expect(agents.find((a) => a.id === 'fake')).toMatchObject({ installed: true })
    expect(agents.find((a) => a.id === 'gemini')).toMatchObject({ installed: false })
  })
})

describe('the prompts', () => {
  it('are built from a task in the person language, never from free text', () => {
    expect(promptFor(TASK)).toBe('Read AGENTS.md and create the course from the request requests/russo-basico.json.')
    expect(promptFor({ kind: 'module', slug: 'russo-basico', module: 2, language: 'pt-BR' })).toBe(
      'Continue o curso courses/russo-basico: escreva o módulo 2 (leia o AGENTS.md).',
    )
  })
})
