/**
 * Your AI: the agents the app can start through ACP (looked up on the shell PATH), which one is in use, a connection
 * test, the API keys for the agents that take one, the instructions in the workspace (the agent kit) and the recent
 * runs. Copied from Find Dreams' "Your AI" screen, in this app's look.
 */

import { useState } from 'react'
import { ArrowSquareOut, CheckCircle, Gauge, Key, Robot } from '@phosphor-icons/react'
import { Badge, Button, Header, Loading, Panel, ScreenError, join } from '@/components/ui'
import { useT } from '@/i18n'
import { api, useData } from '@/lib/api'
import { RunPanel } from '@/agent/RunPanel'
import { useAgents, type DetectedAgent, type Run } from '@/agent/useAgents'

type TestResult = { ok: boolean; latencyMs: number; answer: string; error: string | null }
type KitStatus = { applies: boolean; version: string; installed: string | null; conflicts: string[] }

function AgentRow({ agent, selected, onSelect }: { agent: DetectedAgent; selected: boolean; onSelect: () => void }) {
  const t = useT()
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<TestResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <li className={join('flex flex-col gap-2 rounded-tile border p-4', selected ? 'border-accent' : 'border-line')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">{agent.name}</span>
        {agent.via === 'native' ? (
          <Badge tone="achievement">
            <CheckCircle size={14} weight="fill" aria-hidden />
            {t.agent.installed}
          </Badge>
        ) : agent.via === 'npx' ? (
          <Badge>{t.agent.viaNpx}</Badge>
        ) : (
          <Badge>{t.agent.notInstalled}</Badge>
        )}
        <div className="ml-auto flex gap-2">
          {agent.installed && (
            <Button
              size="small"
              variant="ghost"
              disabled={testing || Boolean(agent.needsSecret)}
              onClick={async () => {
                setTesting(true)
                setError(null)
                setResult(null)
                try {
                  setResult(await api.post<TestResult>(`/api/agents/${agent.id}/test`))
                } catch (e) {
                  setError((e as Error).message)
                } finally {
                  setTesting(false)
                }
              }}
            >
              {testing ? t.agent.testing : t.agent.test}
            </Button>
          )}
          {agent.installed &&
            (selected ? (
              <Badge tone="action">{t.agent.inUse}</Badge>
            ) : (
              <Button size="small" variant="subtle" onClick={onSelect}>
                {t.agent.use}
              </Button>
            ))}
        </div>
      </div>
      <p className="text-sm text-ink-soft">{t.agent.logins[agent.id] ?? agent.login}</p>
      {agent.needsSecret && <p className="text-sm text-gold">{t.agent.needsCli(agent.needsSecret)}</p>}
      {agent.usesPlanLimits && (
        <p className="flex items-start gap-1.5 text-sm text-ink-soft">
          <Gauge size={16} className="mt-0.5 shrink-0" aria-hidden />
          {t.agent.planLimits}
        </p>
      )}
      {!agent.installed && (
        <a
          href={agent.install}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm"
        >
          {t.agent.howToInstall} <ArrowSquareOut size={14} aria-hidden />
        </a>
      )}
      {result && (
        <p className={join('text-sm', result.ok ? 'text-success' : 'text-error')}>
          {result.ok ? t.agent.testOk(result.latencyMs) : `${t.agent.testFailed} ${result.error ?? ''}`}
        </p>
      )}
      {error && <p className="text-sm text-error">{error}</p>}
    </li>
  )
}

function Keys() {
  const t = useT()
  const keys = useData<Record<string, boolean>>('/api/secrets')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  if (!keys.data) return null
  return (
    <Panel className="flex flex-col gap-3 p-6">
      <h2 className="flex items-center gap-2 text-lg">
        <Key size={18} aria-hidden />
        {t.agent.keys}
      </h2>
      <p className="text-sm text-ink-soft">{t.agent.keysNote}</p>
      {Object.entries(keys.data).map(([name, set]) => (
        <form
          key={name}
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            await api.put(`/api/secrets/${name}`, { value: drafts[name] ?? '' })
            setDrafts((d) => ({ ...d, [name]: '' }))
            await keys.reload()
          }}
        >
          <code className="w-44 font-mono text-xs text-ink-soft">{name}</code>
          <Badge tone={set ? 'achievement' : 'neutral'}>{set ? t.agent.keySet : t.agent.keyNotSet}</Badge>
          <input
            type="password"
            autoComplete="off"
            aria-label={name}
            value={drafts[name] ?? ''}
            onChange={(e) => setDrafts((d) => ({ ...d, [name]: e.target.value }))}
            className="h-9 min-w-48 flex-1 rounded-tile border border-line bg-card px-3 text-sm text-ink focus:border-accent focus:outline-none"
          />
          <Button type="submit" size="small" variant="subtle" disabled={!drafts[name]}>
            {t.agent.saveKey}
          </Button>
          {set && (
            <Button
              size="small"
              variant="ghost"
              onClick={async () => {
                await api.put(`/api/secrets/${name}`, { value: null })
                await keys.reload()
              }}
            >
              {t.agent.clearKey}
            </Button>
          )}
        </form>
      ))}
    </Panel>
  )
}

function Kit() {
  const t = useT()
  const kit = useData<KitStatus>('/api/agent-kit')
  if (!kit.data?.applies) return null
  return (
    <Panel className="flex flex-col gap-3 p-6">
      <h2 className="text-lg">{t.agent.kit}</h2>
      <p className="text-sm text-ink-soft">{t.agent.kitNote(kit.data.version)}</p>
      {kit.data.conflicts.length > 0 && (
        <>
          <p className="text-sm text-gold">{t.agent.kitConflicts}</p>
          <ul className="flex flex-col gap-2">
            {kit.data.conflicts.map((file) => (
              <li key={file} className="flex flex-wrap items-center gap-2">
                <code className="font-mono text-xs text-ink">{file}</code>
                <Button
                  size="small"
                  variant="ghost"
                  onClick={async () => {
                    await api.post('/api/agent-kit/resolve', { file, choice: 'keep' })
                    await kit.reload()
                  }}
                >
                  {t.agent.keepMine}
                </Button>
                <Button
                  size="small"
                  variant="subtle"
                  onClick={async () => {
                    await api.post('/api/agent-kit/resolve', { file, choice: 'replace' })
                    await kit.reload()
                  }}
                >
                  {t.agent.useNew}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}

export default function Agent() {
  const t = useT()
  const agents = useAgents()
  const runs = useData<Run[]>('/api/runs')
  if (agents.error) return <ScreenError error={agents.error} onRetry={agents.reload} />
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Header title={t.agent.title} note={t.agent.note} />
      <Panel className="flex flex-col gap-4 p-6">
        <h2 className="flex items-center gap-2 text-lg">
          <Robot size={18} aria-hidden />
          {t.agent.connectTitle}
        </h2>
        <p className="text-sm text-ink-soft">{t.agent.connectNote}</p>
        {!agents.data ? (
          <Loading />
        ) : (
          <ul className="flex flex-col gap-3">
            {agents.data.agents.map((a) => (
              <AgentRow
                key={a.id}
                agent={a}
                selected={agents.data!.selected === a.id}
                onSelect={async () => {
                  await api.put('/api/agents/selected', { id: a.id })
                  await agents.reload()
                }}
              />
            ))}
          </ul>
        )}
      </Panel>
      <Keys />
      <Kit />
      {runs.data && runs.data.length > 0 && (
        <Panel className="flex flex-col gap-3 p-6">
          <h2 className="text-lg">{t.agent.runs}</h2>
          {runs.data.slice(0, 5).map((r) => (
            <RunPanel key={r.id} run={r} />
          ))}
        </Panel>
      )}
    </div>
  )
}
