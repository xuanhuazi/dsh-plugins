#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const version = process.argv[2] || 'v0.1.0'
if (!/^v\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`Invalid version "${version}". Expected something like v0.1.0.`)
  process.exit(1)
}

try {
  execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, stdio: 'ignore' })
} catch {
  console.error('This script must run inside a Git checkout.')
  process.exit(1)
}
const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim()
if (dirty) {
  console.error('Working tree is not clean. Commit or stash changes before building a release archive.')
  process.exit(1)
}

const name = `dsh-plugins-${version}`
const outDir = join(root, 'dist')
mkdirSync(outDir, { recursive: true })
const archive = join(outDir, `${name}.zip`)
execFileSync('git', [
  'archive', '--format=zip', '--prefix=dsh-plugins/', '-o', archive, 'HEAD',
], { cwd: root, stdio: 'inherit' })

const hash = createHash('sha256').update(readFileSync(archive)).digest('hex')
const sums = join(outDir, 'SHA256SUMS.txt')
writeFileSync(sums, `${hash}  ${name}.zip\n`, 'utf8')
console.log(`built ${archive}`)
console.log(`sha256 ${hash}`)
console.log(`wrote ${sums}`)
