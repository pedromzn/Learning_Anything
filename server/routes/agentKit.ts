/**
 * `/api/check` (what the AI's validator in a workspace asks: `status` or `validate`, the same as `npm run course:*`)
 * and `/api/agent-kit` (the kit's version and the files the person edited, with the choice to keep or replace them).
 */

import { Router } from 'express'
import { z } from 'zod'
import { runCheck } from '../../scripts/course.js'
import { kitStatus, resolveConflict } from '../agent/kit.js'

export const agentKitRouter = Router()

const checkSchema = z
  .object({ command: z.enum(['status', 'validate']), args: z.array(z.string().max(200)).max(10).default([]) })
  .strict()

agentKitRouter.post('/check', (req, res) => {
  const { command, args } = checkSchema.parse(req.body)
  res.json({ data: runCheck(command, args) })
})

agentKitRouter.get('/agent-kit', (_req, res) => {
  res.json({ data: kitStatus() })
})

agentKitRouter.post('/agent-kit/resolve', (req, res) => {
  const { file, choice } = z
    .object({ file: z.string().max(300), choice: z.enum(['replace', 'keep']) })
    .strict()
    .parse(req.body)
  res.json({ data: resolveConflict(file, choice) })
})
