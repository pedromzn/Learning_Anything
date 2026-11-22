/**
 * "Run with my AI": hands a task to the connected agent and shows it working, right where the copy-the-prompt text is.
 * Without a ready agent, a link to the "Your AI" screen; the prompt to copy stays next to it either way.
 */

import { useState } from 'react'
import { Gauge, Play, Robot } from '@phosphor-icons/react'
import { Button, LinkButton } from '@/components/ui'
import { useCurrentLanguage, useT } from '@/i18n'
import { api } from '@/lib/api'
import { RunPanel } from './RunPanel'
import { useReadyAgent, useRun, type AgentTask, type Run } from './useAgents'

export function RunWithAgent({ task, className }: { task: AgentTask; className?: string }) {
  const t = useT()
  const language = useCurrentLanguage()
  const agent = useReadyAgent()
  const [started, setStarted] = useState<Run | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useRun(started)

  if (!agent) {
    return (
      <div className={className}>
        <LinkButton to="/agent" variant="subtle" size="small" icon={<Robot size={16} />}>
          {t.agent.connect}
        </LinkButton>
      </div>
    )
  }
  return (
    <div className={`flex flex-col gap-3 ${className ?? ''}`}>
      {run ? (
        <RunPanel run={run} />
      ) : (
        <Button
          icon={<Play size={16} weight="fill" />}
          onClick={async () => {
            setError(null)
            try {
              setStarted(await api.post<Run>('/api/runs', { task: { ...task, language } }))
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        >
          {t.agent.run(agent.name)}
        </Button>
      )}
      {agent.usesPlanLimits && !run && (
        <p className="flex items-start gap-1.5 text-xs text-ink-soft">
          <Gauge size={14} className="mt-0.5 shrink-0" aria-hidden />
          {t.agent.planLimits}
        </p>
      )}
      {error && <p className="text-sm text-error">{error}</p>}
    </div>
  )
}
