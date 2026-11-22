/**
 * Writing through a temporary file, so a crash never leaves half a file for the AI (or the app) to read. The temp name
 * is unpredictable and created exclusively ('wx' fails on anything already there, a symlink included), so a link
 * planted in the workspace cannot redirect the write.
 */

import { randomBytes } from 'node:crypto'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export function writeFileAtomic(target: string, content: string | Buffer): void {
  mkdirSync(path.dirname(target), { recursive: true })
  const temp = path.join(path.dirname(target), `.${path.basename(target)}.${randomBytes(8).toString('hex')}.tmp`)
  writeFileSync(temp, content, { flag: 'wx' })
  renameSync(temp, target)
}
