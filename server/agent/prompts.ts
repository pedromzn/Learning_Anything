/**
 * What the app asks the person's AI to do, built here from a task (never free text from the page): create a course
 * from a request, write the next module or file, fix a file. The same words the app shows for the copy-the-prompt flow,
 * in the language the person uses; the AI then follows AGENTS.md and the skills.
 */

import { z } from 'zod'
import type { Language } from '../../shared/languages.js'
import { languageSchema } from '../../shared/languages.js'
import { validSlug } from '../courses/repository.js'

const slug = z.string().refine(validSlug, 'Invalid course.')
const file = z
  .string()
  .max(200)
  .regex(/^[a-z0-9][a-z0-9./-]*\.json$/, 'Invalid file.')
  .refine((f) => !f.includes('..'), 'Invalid file.')

export const taskSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('create'), slug, language: languageSchema }).strict(),
  z
    .object({ kind: z.literal('module'), slug, module: z.number().int().min(1).max(60), language: languageSchema })
    .strict(),
  z.object({ kind: z.literal('file'), slug, file, language: languageSchema }).strict(),
  z
    .object({ kind: z.literal('fix'), slug, file, problem: z.string().trim().max(500), language: languageSchema })
    .strict(),
])
export type Task = z.infer<typeof taskSchema>

const WORDS: Record<Language, (t: Task) => string> = {
  en: (t) => {
    switch (t.kind) {
      case 'create':
        return `Read AGENTS.md and create the course from the request requests/${t.slug}.json.`
      case 'module':
        return `Continue the course courses/${t.slug}: write module ${t.module} (read AGENTS.md).`
      case 'file':
        return `Continue the course courses/${t.slug}: write ${t.file} (read AGENTS.md).`
      case 'fix':
        return `Fix courses/${t.slug}/${t.file}: ${t.problem} (read AGENTS.md).`
    }
  },
  'pt-BR': (t) => {
    switch (t.kind) {
      case 'create':
        return `Leia o AGENTS.md e crie o curso a partir do pedido requests/${t.slug}.json.`
      case 'module':
        return `Continue o curso courses/${t.slug}: escreva o módulo ${t.module} (leia o AGENTS.md).`
      case 'file':
        return `Continue o curso courses/${t.slug}: escreva ${t.file} (leia o AGENTS.md).`
      case 'fix':
        return `Corrija courses/${t.slug}/${t.file}: ${t.problem} (leia o AGENTS.md).`
    }
  },
}

/** The prompt for a task, in the person's language. Problem text from a validator is data, quoted as such. */
export function promptFor(task: Task): string {
  return WORDS[task.language](task)
}
