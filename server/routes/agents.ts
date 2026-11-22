/** `/api/agents` (which agents exist, which is chosen, a connection test, API keys) and `/api/runs` (tasks run by it). */

import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import { HttpError } from '../errors.js'
import { KNOWN_SECRETS, secrets } from '../secrets.js'
import { setPreference } from '../progress/preferences.js'
import { AGENTS, detectAll } from '../agent/registry.js'
import { taskSchema } from '../agent/prompts.js'
import { answerPermission, cancelRun, getRun, listRuns, selectedAgent, startRun, testAgent } from '../agent/runner.js'

export const agentsRouter = Router()

/** Express 4 does not catch async errors: pass them to the error handler. */
const route =
  (f: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(f(req, res, next)).catch(next)

agentsRouter.get(
  '/agents',
  route(async (_req, res) => {
    res.json({ data: { agents: await detectAll(secrets.has), selected: selectedAgent() } })
  }),
)

agentsRouter.put('/agents/selected', (req, res) => {
  const { id } = z.object({ id: z.string().nullable() }).strict().parse(req.body)
  if (id !== null && !AGENTS.some((a) => a.id === id)) throw new HttpError(404, 'Unknown agent.', 'not_found')
  setPreference('agent', id)
  res.json({ data: { selected: id } })
})

agentsRouter.post(
  '/agents/:id/test',
  route(async (req, res) => {
    res.json({ data: await testAgent(String(req.params.id)) })
  }),
)

/** API keys: set or clear; the page only ever learns whether one is set. */
agentsRouter.get('/secrets', (_req, res) => {
  res.json({ data: Object.fromEntries(KNOWN_SECRETS.map((n) => [n, secrets.has(n)])) })
})

agentsRouter.put('/secrets/:name', (req, res) => {
  const name = z.enum(KNOWN_SECRETS).parse(req.params.name)
  const { value } = z
    .object({ value: z.string().trim().max(500).nullable() })
    .strict()
    .parse(req.body)
  secrets.set(name, value || null)
  res.json({ data: { [name]: secrets.has(name) } })
})

agentsRouter.get('/runs', (_req, res) => {
  res.json({ data: listRuns() })
})

agentsRouter.post(
  '/runs',
  route(async (req, res) => {
    const { task, agent } = z.object({ task: taskSchema, agent: z.string().optional() }).strict().parse(req.body)
    res.status(202).json({ data: await startRun(task, agent) })
  }),
)

agentsRouter.get('/runs/:id', (req, res) => {
  res.json({ data: getRun(String(req.params.id)) })
})

agentsRouter.post(
  '/runs/:id/cancel',
  route(async (req, res) => {
    res.json({ data: await cancelRun(String(req.params.id)) })
  }),
)

agentsRouter.post('/runs/:id/permission', (req, res) => {
  const { permissionId, optionId } = z
    .object({ permissionId: z.string(), optionId: z.string().nullable() })
    .strict()
    .parse(req.body)
  answerPermission(String(req.params.id), permissionId, optionId)
  res.json({ data: { ok: true } })
})
