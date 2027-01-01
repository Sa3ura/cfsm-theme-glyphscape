import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { nextReleaseMeta } from './release-meta.mjs'

const release = {
  tag_name: 'v1.0.0',
  published_at: '2027-01-01T16:40:06Z',
  draft: false,
  prerelease: false,
}
const current = { version: '1.0.0', publishedAt: release.published_at }

it('listens for both initial publication and promotion of an existing prerelease', () => {
  const workflow = readFileSync('.github/workflows/release-meta.yml', 'utf8')
  const types = workflow.match(/^on:\s+release:\s+types:\s*\[([^\]]+)\]/m)?.[1]
  expect(types?.split(',').map(type => type.trim()).sort()).toEqual(['published', 'released'])
})

function runCli(input, ...args) {
  return spawnSync(process.execPath, ['scripts/release-meta.mjs', ...args], { input, encoding: 'utf8' })
}

it('reads a release from stdin and writes only the manifest to stdout', () => {
  const result = runCli(JSON.stringify(release))
  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout)).toEqual(current)
})

it('reads the previous file and emits nothing on a repeated event', ({ onTestFinished }) => {
  const dir = mkdtempSync(join(tmpdir(), 'glyphscape-release-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'current.json')
  writeFileSync(file, JSON.stringify(current))
  expect(runCli(JSON.stringify(release), file)).toMatchObject({ status: 0, stdout: '' })
  const upgrade = runCli(JSON.stringify({ ...release, tag_name: 'v1.0.1' }), file)
  expect(upgrade.status).toBe(0)
  expect(JSON.parse(upgrade.stdout)).toEqual({ ...current, version: '1.0.1' })
  expect(runCli(JSON.stringify({ ...release, tag_name: 'v0.9.0' }), file)).toMatchObject({ status: 1, stdout: '' })
  expect(readFileSync(file, 'utf8')).toBe(JSON.stringify(current))
})

it.each(['', '{"tag_name":', '{"message":"API rate limit exceeded"}'])(
  'fails without producing a candidate manifest for invalid stdin %j', input => {
    expect(runCli(input)).toMatchObject({ status: 1, stdout: '' })
  },
)

it('initializes only the two public fields from the v1.0.0 release', () => {
  expect(nextReleaseMeta({ ...release, body: 'notes', assets: [] })).toEqual(current)
})

it.each([
  ['1.0.0', '1.0.1'],
  ['1.9.9', '1.10.0'],
  ['1.10.0', '2.0.0'],
])('advances from %s to %s in numeric order', (previous, version) => {
  expect(nextReleaseMeta({ ...release, tag_name: 'v' + version }, { ...current, version: previous }))
    .toEqual({ ...current, version })
})

it.each([
  { draft: true, published_at: null },
  { prerelease: true, tag_name: 'v1.1.0-beta.1' },
])('ignores unpublished and prerelease data: %j', flags => {
  expect(nextReleaseMeta({ ...release, ...flags })).toBeNull()
})

it('leaves the original publication time intact on a repeated sync', () => {
  expect(nextReleaseMeta({ ...release, published_at: '2027-01-02T00:00:00Z' }, current)).toBeNull()
})

it('refuses to replace a newer version with a late release', () => {
  expect(() => nextReleaseMeta({ ...release, tag_name: 'v1.9.9' }, { ...current, version: '1.10.0' }))
    .toThrow(/downgrade/i)
})

it.each(['1.0.0', 'v1.0', 'v01.0.0', 'v1.0.0-beta', 'v1.0.0+dev', 'v1.0.0\n', null])(
  'rejects an invalid stable tag %j', tag_name => {
    expect(() => nextReleaseMeta({ ...release, tag_name })).toThrow(/version/i)
  },
)

it.each([{ message: 'API error' }, { ...release, published_at: '2027-02-30T00:00:00Z' }, { ...release, published_at: null }])(
  'rejects incomplete or invalid release data: %j', data => {
    expect(() => nextReleaseMeta(data)).toThrow()
  },
)

it.each([null, {}, { ...current, version: 'bad' }, { ...current, publishedAt: '' }])(
  'does not treat a broken existing manifest as a first run: %j', data => {
    expect(() => nextReleaseMeta(release, data)).toThrow()
  },
)
