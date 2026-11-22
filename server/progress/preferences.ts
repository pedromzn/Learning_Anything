/**
 * Small app preferences (the chosen agent, the theme…) in `data/preferences.json`: settings, not progress, so they stay
 * out of the progress database and its migrations.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import { writeFileAtomic } from '../agent/files.js'

const file = () => path.join(config.dataFolder, 'preferences.json')

function readAll(): Record<string, string> {
  try {
    const data = JSON.parse(readFileSync(file(), 'utf8')) as unknown
    return data && typeof data === 'object' ? (data as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function getPreference(key: string): string | null {
  const value = readAll()[key]
  return typeof value === 'string' ? value : null
}

export function setPreference(key: string, value: string | null): void {
  const all = readAll()
  if (value === null) delete all[key]
  else all[key] = value
  writeFileAtomic(file(), `${JSON.stringify(all, null, 2)}\n`)
}
