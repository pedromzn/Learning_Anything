/**
 * `/api/setup`: the optional parts, installed from the app (the desktop has no npm; the web version may use the same
 * buttons or the npm scripts). Each install runs once in the background, in this process, and the page polls its state.
 * Also `/api/examples`: in a separate workspace (the desktop), the example courses that ship with the app, copied into
 * the person's folder when they ask.
 */

import { cpSync, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { Router } from 'express'
import { z } from 'zod'
import { install as installVoice } from '../../scripts/voice.js'
import { installFeynman } from '../../scripts/feynman.js'
import { config } from '../config.js'
import { HttpError } from '../errors.js'
import { invalidateCache, listSlugs, validSlug } from '../courses/repository.js'
import { forgetOllamaState, ollamaState } from '../feynman/brain.js'
import { listenerInstalled } from '../feynman/listener.js'
import { modelsState } from '../focus/models.js'
import { ffmpegInstalled, kokoroInstalled } from '../video/voice.js'
import { pendingVideos, startVideos, videoJob } from '../video/jobs.js'

export const setupRouter = Router()

type Part = 'voice' | 'feynman'
type Job = { status: 'idle' | 'running' | 'done' | 'failed'; error: string | null }
const jobs: Record<Part, Job> = { voice: { status: 'idle', error: null }, feynman: { status: 'idle', error: null } }

const INSTALLERS: Record<Part, () => Promise<unknown>> = {
  voice: () => installVoice(),
  // the Feynman lesson: the voice, the local Whisper and (if Ollama runs) a model for Mandy
  feynman: () => installFeynman([]),
}

setupRouter.get('/setup', async (_req, res, next) => {
  try {
    res.json({
      data: {
        desktop: config.separateWorkspace,
        voice: kokoroInstalled(),
        listener: listenerInstalled(),
        ffmpeg: await ffmpegInstalled(),
        ollama: await ollamaState(),
        focus: modelsState(),
        jobs,
      },
    })
  } catch (e) {
    next(e)
  }
})

setupRouter.post('/setup/:part', (req, res) => {
  const part = z.enum(['voice', 'feynman']).parse(req.params.part)
  if (jobs[part].status !== 'running') {
    jobs[part] = { status: 'running', error: null }
    INSTALLERS[part]().then(
      () => {
        jobs[part] = { status: 'done', error: null }
        forgetOllamaState()
      },
      (error: unknown) => {
        jobs[part] = { status: 'failed', error: error instanceof Error ? error.message : String(error) }
      },
    )
  }
  res.status(202).json({ data: jobs[part] })
})

// ── example courses (desktop) ────────────────────────────────────────────────

const examplesFolder = () => path.join(config.resourcesFolder, 'examples')

function availableExamples(): string[] {
  if (!config.separateWorkspace || !existsSync(examplesFolder())) return []
  const installed = new Set(listSlugs())
  return readdirSync(examplesFolder(), { withFileTypes: true })
    .filter((e) => e.isDirectory() && validSlug(e.name) && !installed.has(e.name))
    .map((e) => e.name)
    .sort()
}

setupRouter.get('/examples', (_req, res) => {
  res.json({ data: availableExamples() })
})

setupRouter.post('/examples', (_req, res) => {
  const added: string[] = []
  for (const slug of availableExamples()) {
    // never over a course the person has: availableExamples already left out the slugs that exist
    cpSync(path.join(examplesFolder(), slug), path.join(config.coursesFolder, slug), {
      recursive: true,
      errorOnExist: true,
      force: false,
    })
    invalidateCache(slug)
    added.push(slug)
  }
  if (!added.length) throw new HttpError(409, 'No example courses left to add.', 'nothing_to_add')
  res.status(201).json({ data: added })
})

// ── videos ───────────────────────────────────────────────────────────────────

/** How many video lessons of a course need a render, and the job producing them (if any). */
setupRouter.get('/courses/:slug/videos', (req, res) => {
  const slug = String(req.params.slug)
  if (!validSlug(slug)) throw new HttpError(404, 'Course not found.', 'not_found')
  res.json({ data: { pending: pendingVideos(slug).lessons.length, job: videoJob(slug) } })
})

setupRouter.post('/courses/:slug/videos', (req, res) => {
  const slug = String(req.params.slug)
  if (!validSlug(slug)) throw new HttpError(404, 'Course not found.', 'not_found')
  res.status(202).json({ data: startVideos(slug) })
})
