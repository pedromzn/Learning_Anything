/**
 * The server configuration, all through environment variables (with a `.env` at the root, if there is one). No dotenv:
 * Node reads the file on its own.
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

try {
  process.loadEnvFile(path.join(root, '.env'))
} catch {
  /* no .env: the defaults apply */
}

/**
 * Three roots, so the same server runs as the web version (the repository is everything, as always) and inside the
 * desktop app (the courses in a folder of the person's, the generated data in the app's data folder, the workers
 * shipped as resources):
 *
 * - `LA_WORKSPACE`: where the courses and requests live — the folder the person's AI writes in. Default: this repo.
 * - `LA_DATA`: what is generated and stays private — progress database, voices, focus models, cache. Default: `data/`.
 * - `LA_RESOURCES`: the files that must exist on disk for other programs — the Python workers (`voice/`), the video
 *   renderer (`render/`) and the agent kit. Default: this repo.
 */
const workspaceFolder = path.resolve(root, process.env.LA_WORKSPACE || '.')
const resourcesFolder = path.resolve(root, process.env.LA_RESOURCES || '.')

export const config = {
  port: Number(process.env.PORT) || 3040,
  host: process.env.HOST || '127.0.0.1',
  production: process.env.NODE_ENV === 'production',
  root,
  /** the person's folder: courses and requests (in the web version, this repository) */
  workspaceFolder,
  /** the content: the AI writes here */
  coursesFolder: path.join(workspaceFolder, 'courses'),
  /** the requests from "New course" */
  requestsFolder: path.join(workspaceFolder, 'requests'),
  /** what is generated and stays out of git: database, voices, cache */
  dataFolder: path.resolve(root, process.env.LA_DATA || 'data'),
  /** files other programs read from disk: voice/ (Python), render/ (Remotion), agent-kit/ */
  resourcesFolder,
  /** true when the workspace is not this repository (the desktop app): the AI there has no npm, only the validator */
  separateWorkspace: workspaceFolder !== root,
}
