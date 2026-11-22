/**
 * The optional parts, installed with a button (the desktop has no npm; the web version can use it too): the voice of
 * the videos and of Mandy (Kokoro), Mandy's ears (Whisper), and the state of Ollama and ffmpeg, which the person
 * installs on their own. In the desktop app, also the folder where the courses live.
 */

import { useEffect } from 'react'
import { ArrowSquareOut, CheckCircle, Circle, CircleNotch, FolderOpen, WarningCircle } from '@phosphor-icons/react'
import { Button, Panel } from '@/components/ui'
import { useT } from '@/i18n'
import { api, useData } from '@/lib/api'

type Job = { status: 'idle' | 'running' | 'done' | 'failed'; error: string | null }
interface Setup {
  desktop: boolean
  voice: boolean
  listener: boolean
  ffmpeg: boolean
  ollama: { ok: boolean; model?: string | null }
  jobs: { voice: Job; feynman: Job }
}

/** Only in the desktop app (the preload exposes it). */
const desktop = (
  window as unknown as { laDesktop?: { chooseWorkspace(): Promise<string | null>; revealWorkspace(): Promise<string> } }
).laDesktop

function Row({ ok, title, note, action }: { ok: boolean; title: string; note: string; action?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start gap-3 py-3">
      {ok ? (
        <CheckCircle size={20} weight="fill" className="mt-0.5 shrink-0 text-success" />
      ) : (
        <Circle size={20} className="mt-0.5 shrink-0 text-ink-faint" />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{title}</p>
        <p className="text-sm text-ink-soft">{note}</p>
      </div>
      {action}
    </li>
  )
}

function InstallButton({ job, onClick, label }: { job: Job; onClick: () => void; label: string }) {
  const t = useT()
  if (job.status === 'running')
    return (
      <span className="flex items-center gap-2 text-sm text-ink-soft">
        <CircleNotch size={16} className="animate-spin" /> {t.setup.installing}
      </span>
    )
  return (
    <Button size="small" variant="subtle" onClick={onClick}>
      {job.status === 'failed' ? t.setup.retry : label}
    </Button>
  )
}

export function SetupSection() {
  const t = useT()
  const setup = useData<Setup>('/api/setup')
  const running = setup.data && Object.values(setup.data.jobs).some((j) => j.status === 'running')
  // while something installs, check again every few seconds
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => void setup.reload(), 3000)
    return () => window.clearInterval(timer)
  }, [running, setup])
  if (!setup.data) return null
  const s = setup.data
  const install = async (part: 'voice' | 'feynman') => {
    await api.post(`/api/setup/${part}`)
    await setup.reload()
  }
  const failed = Object.entries(s.jobs).filter(([, j]) => j.status === 'failed')
  return (
    <Panel className="flex flex-col gap-2 p-6">
      <h2 className="text-[19px]">{t.setup.title}</h2>
      <p className="text-sm text-ink-soft">{t.setup.note}</p>
      <ul className="divide-y divide-line">
        <Row
          ok={s.voice}
          title={t.setup.voice}
          note={t.setup.voiceNote}
          action={
            !s.voice && <InstallButton job={s.jobs.voice} label={t.setup.install} onClick={() => install('voice')} />
          }
        />
        <Row
          ok={s.listener}
          title={t.setup.listener}
          note={t.setup.listenerNote}
          action={
            !s.listener && (
              <InstallButton job={s.jobs.feynman} label={t.setup.install} onClick={() => install('feynman')} />
            )
          }
        />
        <Row
          ok={s.ollama.ok}
          title={t.setup.ollama}
          note={s.ollama.ok ? t.setup.ollamaOk(s.ollama.model ?? null) : t.setup.ollamaNote}
          action={
            !s.ollama.ok && (
              <a
                href="https://ollama.com/download"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm"
              >
                ollama.com <ArrowSquareOut size={14} />
              </a>
            )
          }
        />
        <Row ok={s.ffmpeg} title="ffmpeg" note={s.ffmpeg ? t.setup.ffmpegOk : t.setup.ffmpegNote} />
      </ul>
      {failed.map(([part, j]) => (
        <p key={part} className="flex items-start gap-2 text-sm text-error">
          <WarningCircle size={16} className="mt-0.5 shrink-0" /> {j.error}
        </p>
      ))}
      {s.desktop && desktop && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <p className="w-full text-sm text-ink-soft">{t.setup.folderNote}</p>
          <Button
            size="small"
            variant="subtle"
            icon={<FolderOpen size={16} />}
            onClick={() => void desktop.revealWorkspace()}
          >
            {t.setup.revealFolder}
          </Button>
          <Button size="small" variant="ghost" onClick={() => void desktop.chooseWorkspace()}>
            {t.setup.chooseFolder}
          </Button>
        </div>
      )}
    </Panel>
  )
}

/** The example courses that ship with the desktop app, offered in an empty folder. */
export function ExamplesButton({ onAdded }: { onAdded: () => void }) {
  const t = useT()
  const examples = useData<string[]>('/api/examples')
  if (!examples.data?.length) return null
  return (
    <Button
      variant="subtle"
      className="mt-3"
      onClick={async () => {
        await api.post('/api/examples')
        await examples.reload()
        onAdded()
      }}
    >
      {t.setup.addExamples(examples.data.length)}
    </Button>
  )
}
