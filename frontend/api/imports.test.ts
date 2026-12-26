import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Vercel runs these functions as plain ES modules, where an import without ".js" can't be found and the
 * whole function crashes. The build and the other tests don't notice, so this follows every import.
 */
const follow = (file: string, seen: Set<string>, broken: string[]) => {
  if (seen.has(file)) return
  seen.add(file)
  for (const [, from, bare] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\b(?!\s+type\b)[^;'"]*?from\s+['"](\.[^'"]+)['"]|^import\s+['"](\.[^'"]+)['"]/gm)) {
    const target = from ?? bare, source = join(dirname(file), target.replace(/\.js$/, '.ts'))
    if (!target.endsWith('.js') || !existsSync(source)) broken.push(`${file}: ${target}`)
    else follow(source, seen, broken)
  }
}

describe('the online functions', () => {
  const functions = readdirSync('api').filter((name) => !name.endsWith('.test.ts'))
  it.each(functions)('%s can load on the server', (name) => {
    const broken: string[] = []
    follow(join('api', name), new Set(), broken)
    expect(broken).toEqual([])
  })
})
