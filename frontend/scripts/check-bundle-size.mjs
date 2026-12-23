#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const MAX_ENTRY_BYTES = 400_000

export async function checkBundleSize(manifestPath, maxBytes = MAX_ENTRY_BYTES) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const entries = Object.values(manifest).filter((asset) => asset?.isEntry && typeof asset.file === 'string')
  if (entries.length !== 1) throw new Error(`Expected one Vite entry asset, found ${entries.length}.`)
  const entryPath = resolve(dirname(manifestPath), '..', entries[0].file)
  const bytes = (await stat(entryPath)).size
  const result = { bytes, maxBytes, file: entries[0].file, passed: bytes <= maxBytes }
  process.stdout.write(`${result.passed ? 'PASS' : 'FAIL'} main entry ${result.file}: ${bytes} bytes (budget ${maxBytes})\n`)
  return result
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const manifestPath = process.argv[2]
  if (!manifestPath) {
    process.stderr.write('Usage: node scripts/check-bundle-size.mjs <manifest.json>\n')
    process.exitCode = 2
  } else {
    try {
      const result = await checkBundleSize(resolve(manifestPath))
      if (!result.passed) process.exitCode = 1
    } catch (error) {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
      process.exitCode = 2
    }
  }
}
