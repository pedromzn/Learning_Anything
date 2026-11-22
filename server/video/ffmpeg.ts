/**
 * Which ffmpeg (and ffprobe) to run: the person's own, when it is on the PATH; otherwise the one that ships inside
 * Remotion's compositor package for this system (the renderer needs it anyway). So the videos and Mandy's ears work
 * without installing ffmpeg — in the desktop app above all, where nobody runs `brew install`.
 *
 * The bundled binary loads its libraries from its own folder: it runs with that folder as the working directory and
 * on the library path, as Remotion itself runs it. In the packaged app it lives in `app.asar.unpacked`.
 */

import { execFile, type ExecFileOptions } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
type Tool = 'ffmpeg' | 'ffprobe'

/** `@remotion/compositor-darwin-arm64`, `-linux-x64-gnu`, `-win32-x64-msvc`… */
function compositorPackage(): string | null {
  const { platform, arch } = process
  if (platform === 'darwin') return `@remotion/compositor-darwin-${arch}`
  if (platform === 'win32' && arch === 'x64') return '@remotion/compositor-win32-x64-msvc'
  if (platform === 'linux') return `@remotion/compositor-linux-${arch}-gnu`
  return null
}

/** The folder of the bundled binaries, or null when this system has none installed. */
export function bundledFolder(): string | null {
  const name = compositorPackage()
  if (!name) return null
  try {
    const folder = path.dirname(createRequire(import.meta.url).resolve(`${name}/package.json`))
    // if the app is ever packed into an asar archive again, executables run from its unpacked copy
    const real = folder.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`)
    return existsSync(path.join(real, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')) ? real : null
  } catch {
    return null
  }
}

async function onPath(tool: Tool): Promise<boolean> {
  try {
    await execFileAsync(tool, ['-version'], { timeout: 10_000 })
    return true
  } catch (error) {
    // the command exists but exited with an error: still "exists"; only ENOENT means it is not there
    return (error as NodeJS.ErrnoException).code !== 'ENOENT'
  }
}

let resolved: Promise<{ folder: string | null } | null> | null = null

/** Decided once per process: the system's ffmpeg (folder null), the bundled one, or none. */
function choice() {
  resolved ??= (async () => {
    if ((await onPath('ffmpeg')) && (await onPath('ffprobe'))) return { folder: null }
    const folder = bundledFolder()
    return folder ? { folder } : null
  })()
  return resolved
}

export async function ffmpegAvailable(): Promise<boolean> {
  return (await choice()) !== null
}

/** Runs ffmpeg or ffprobe (whichever is available) and returns its output. */
export async function runTool(
  tool: Tool,
  args: string[],
  options: ExecFileOptions = {},
): Promise<{ stdout: string; stderr: string }> {
  const picked = await choice()
  if (!picked) throw Object.assign(new Error(`${tool} not found`), { code: 'ENOENT' })
  if (!picked.folder) {
    const { stdout, stderr } = await execFileAsync(tool, args, { maxBuffer: 20 * 1024 * 1024, ...options })
    return { stdout: String(stdout), stderr: String(stderr) }
  }
  const folder = picked.folder
  const file = path.join(folder, process.platform === 'win32' ? `${tool}.exe` : tool)
  const libraryVar =
    process.platform === 'darwin' ? 'DYLD_LIBRARY_PATH' : process.platform === 'linux' ? 'LD_LIBRARY_PATH' : 'PATH'
  const env = {
    ...process.env,
    ...options.env,
    [libraryVar]: [folder, process.env[libraryVar]].filter(Boolean).join(path.delimiter),
  }
  const { stdout, stderr } = await execFileAsync(file, args, {
    maxBuffer: 20 * 1024 * 1024,
    ...options,
    cwd: folder,
    env,
  })
  return { stdout: String(stdout), stderr: String(stderr) }
}

/**
 * Whether ffmpeg can write HLS itself (the system's can; Remotion's minimal build has no \`hls\` muxer). Without it,
 * the video becomes one MPEG-TS segment with a playlist written by the app: it plays the same, it only loads whole.
 */
export async function canWriteHls(): Promise<boolean> {
  const picked = await choice()
  return picked !== null && picked.folder === null
}
