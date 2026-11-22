/**
 * "Generate videos" from the app: the video lessons of a course whose video is missing or out of date (the script
 * changed after the render), produced one after the other in the background — the same work as
 * `npm run course:video -- <slug>`, without a terminal (the desktop app has none). One job per course; the page polls
 * its state, and the course updates by itself as each video lands (the file watcher).
 */

import { lessonStatus } from '../../scripts/course.js'
import type { Script } from '../../shared/video.js'
import { HttpError } from '../errors.js'
import { readCourse } from '../courses/repository.js'
import { produceVideo } from './production.js'

export interface VideoJob {
  status: 'running' | 'done' | 'failed'
  total: number
  done: number
  failed: number
  /** what is happening now (the lesson and the step), for the progress line */
  current: string | null
  error: string | null
}

const jobs = new Map<string, VideoJob>()

/** The video lessons of a course that need a render. */
export function pendingVideos(slug: string) {
  const course = readCourse(slug)
  if (!course) throw new HttpError(404, 'Course not found.', 'not_found')
  const lessons = course.modules
    .flatMap((m) => m.lessons)
    .filter((a) => a.plan.type === 'video' && a.content)
    .filter((a) => {
      const status = lessonStatus(course, a)
      return status === 'no-video' || status === 'outdated'
    })
  return { course, lessons }
}

export function videoJob(slug: string): VideoJob | null {
  return jobs.get(slug) ?? null
}

/** Starts (or returns) the job for a course. Resolves at once; the work goes on in the background. */
export function startVideos(slug: string): VideoJob {
  const running = jobs.get(slug)
  if (running?.status === 'running') return running
  const { course, lessons } = pendingVideos(slug)
  if (!lessons.length) throw new HttpError(409, 'Every video of this course is up to date.', 'nothing_to_do')
  const job: VideoJob = { status: 'running', total: lessons.length, done: 0, failed: 0, current: null, error: null }
  jobs.set(slug, job)
  void (async () => {
    for (const a of lessons) {
      const name = `${a.module}.${a.order} ${a.plan.title}`
      job.current = name
      try {
        await produceVideo(
          { slug, module: a.module, lesson: a.order, script: a.content as Script, language: course.brief.language },
          { onProgress: (m) => (job.current = `${name} — ${m}`) },
        )
        job.done++
      } catch (error) {
        job.failed++
        job.error = error instanceof Error ? error.message : String(error)
      }
    }
    job.current = null
    job.status = job.failed && !job.done ? 'failed' : 'done'
  })()
  return job
}
