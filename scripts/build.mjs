import { build, context } from 'esbuild'
import { cp, mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'

const dev = process.argv.includes('--watch') || process.argv.includes('--open')
const open = process.argv.includes('--open')
const opts = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  charset: 'utf8',
  logLevel: 'info',
  outfile: dev ? 'public/mhm.js' : 'dist/mhm.js',
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  write: !dev,
}
if (!dev) {
  await mkdir('dist', { recursive: true })
  await cp('public', 'dist', { recursive: true })
  await build(opts)
  console.log('MHM • Open dist/index.html directly or serve dist/ as a static site.')
} else {
  const host = '127.0.0.1'
  const port = Number(process.env.PORT || 7381)
  const url = `http://${host}:${port}/`
  const existing = await fetch(url, { signal: AbortSignal.timeout(700) })
    .then((r) => r.text())
    .catch(() => '')
  if (existing.includes('id="mhm-game"')) {
    console.log('MHM is already running at', url)
  } else {
    const ctx = await context(opts)
    try {
      await ctx.watch()
      await ctx.serve({ host, port, servedir: 'public' })
    } catch (e) {
      await ctx.dispose()
      throw e
    }
    console.log('MHM •', url, '• Ctrl+C to exit')
  }
  if (open) {
    const [cmd, ...args] =
      process.platform === 'win32'
        ? ['explorer.exe', url]
        : [process.platform === 'darwin' ? 'open' : 'xdg-open', url]
    spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  }
}
