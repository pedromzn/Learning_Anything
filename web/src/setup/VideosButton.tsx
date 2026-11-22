/**
 * "Generate videos": renders the video lessons of a course whose video is missing or out of date, in the background,
 * on this computer (local voice, render, HLS). The same work as `npm run course:video`, with a button — the desktop
 * app has no terminal. Shows the progress while it runs; the lessons update by themselves as each video lands.
 */

import { useEffect } from 'react'
import { CircleNotch, FilmSlate, WarningCircle } from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import { useT } from '@/i18n'
import { api, useData } from '@/lib/api'

interface VideoState {
  pending: number
  job: {
    status: 'running' | 'done' | 'failed'
    total: number
    done: number
    failed: number
    current: string | null
    error: string | null
  } | null
}

export function VideosButton({ slug, className }: { slug: string; className?: string }) {
  const t = useT()
  const state = useData<VideoState>(`/api/courses/${slug}/videos`)
  const running = state.data?.job?.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => void state.reload(), 2500)
    return () => window.clearInterval(timer)
  }, [running, state])
  if (!state.data) return null
  const { pending, job } = state.data
  if (!pending && !job) return null
  return (
    <div className={`flex flex-col gap-2 ${className ?? ''}`}>
      {running ? (
        <p className="flex items-center gap-2 text-sm text-ink">
          <CircleNotch size={16} className="shrink-0 animate-spin text-accent-ink" />
          <span>
            {t.videos.progress(job!.done + job!.failed + 1, job!.total)}
            {job!.current && <span className="block text-xs text-ink-faint">{job!.current}</span>}
          </span>
        </p>
      ) : (
        pending > 0 && (
          <Button
            size="small"
            variant="subtle"
            icon={<FilmSlate size={16} />}
            onClick={async () => {
              await api.post(`/api/courses/${slug}/videos`)
              await state.reload()
            }}
          >
            {t.videos.generate(pending)}
          </Button>
        )
      )}
      {!running && pending > 0 && <p className="text-xs text-ink-faint">{t.videos.note}</p>}
      {job?.error && !running && (
        <p className="flex items-start gap-2 text-sm text-error">
          <WarningCircle size={16} className="mt-0.5 shrink-0" /> {job.error}
        </p>
      )}
    </div>
  )
}
