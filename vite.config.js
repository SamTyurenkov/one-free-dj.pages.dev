import { cp, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'

const staticEntries = [
  'build',
  'favicon.png',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'apple-touch-icon.png',
  'site.webmanifest',
  '_headers',
]

function copyStaticEntries() {
  return {
    name: 'copy-static-entries',
    apply: 'build',
    async closeBundle() {
      await mkdir('dist', { recursive: true })

      await Promise.all(staticEntries.map(async (entry) => {
        if (!existsSync(entry)) return
        await cp(entry, `dist/${entry}`, { recursive: true })
      }))
    },
  }
}

export default defineConfig({
  plugins: [copyStaticEntries()],
})
