import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import pkg from '../package.json'

let fixture
afterEach(() => {
  if (fixture) rmSync(fixture, { recursive: true, force: true })
  fixture = undefined
})

function sourceArchive(version, locked = version) {
  fixture = mkdtempSync(join(tmpdir(), 'glyphscape-build-'))
  writeFileSync(join(fixture, 'package.json'), JSON.stringify({ name: pkg.name, version }))
  writeFileSync(join(fixture, 'package-lock.json'), JSON.stringify({ version: locked, packages: { '': { version: locked } } }))
  return fixture
}

it('injects the same public metadata for the current checkout on every run', async () => {
  expect(typeof __GLYPHSCAPE_BUILD__).toBe('object')
  const { readBuildInfo } = await import('./build-info.mjs')
  expect(__GLYPHSCAPE_BUILD__).toEqual(readBuildInfo(process.cwd()))
  expect(__GLYPHSCAPE_BUILD__).toMatchObject({ name: pkg.name, version: pkg.version })
  expect(__GLYPHSCAPE_BUILD__.channel).toBe(pkg.version.split('+')[0].includes('-') ? 'prerelease' : 'stable')
  if (existsSync('.git')) {
    const [sha, time] = execFileSync('git', ['log', '-1', '--format=%H %ct'], { encoding: 'utf8' }).trim().split(' ')
    const env = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'example/theme', GITHUB_SHA: sha }
    expect(readBuildInfo(process.cwd(), env)).toMatchObject({
      repository: 'example/theme', commit: sha, sourceTime: new Date(Number(time) * 1000).toISOString(),
    })
    expect(() => readBuildInfo(process.cwd(), { ...env, GITHUB_REPOSITORY: 'owner/theme?query' })).toThrow(/repository/i)
    expect(() => readBuildInfo(process.cwd(), { ...env, GITHUB_SHA: '0'.repeat(40) })).toThrow(/commit/i)
  }
})

it.skipIf(!existsSync('.git'))('omits source provenance only for local checkouts with build source changes', async () => {
  const { readBuildInfo } = await import('./build-info.mjs')
  fixture = mkdtempSync(join(tmpdir(), 'glyphscape-checkout-'))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_')))
  const git = (...args) => execFileSync('git', args, { cwd: fixture, env, encoding: 'utf8' }).trim()
  git('clone', '--shared', '--quiet', '--no-tags', '--single-branch', '-c', 'core.autocrlf=false', process.cwd(), '.')
  git('remote', 'set-url', 'origin', 'https://github.com/Sa3ura/cfsm-theme-glyphscape.git')
  const [commit, time] = git('show', '-s', '--format=%H %ct', 'HEAD').split(' ')
  const sourceTime = new Date(Number(time) * 1000).toISOString()
  const clean = readBuildInfo(fixture, {})
  expect(clean).toMatchObject({ commit, sourceTime, repository: 'Sa3ura/cfsm-theme-glyphscape' })
  const versionOnly = { ...clean, commit: '', sourceTime: '', repository: '' }

  appendFileSync(join(fixture, 'CLAUDE.md'), '\nlocal note\n')
  writeFileSync(join(fixture, 'AGENTS.md'), 'local note')
  mkdirSync(join(fixture, '.codegraph'), { recursive: true })
  writeFileSync(join(fixture, '.codegraph', 'fixture'), 'local index')
  expect(readBuildInfo(fixture, {})).toEqual(clean)

  const untracked = join(fixture, 'src', 'local-theme.ts')
  writeFileSync(untracked, 'export {}\n')
  expect.soft(readBuildInfo(fixture, {}), 'untracked source').toEqual(versionOnly)
  rmSync(untracked)

  appendFileSync(join(fixture, 'src', 'main.tsx'), '\n// local change\n')
  expect.soft(readBuildInfo(fixture, {}), 'modified source').toEqual(versionOnly)
  git('add', '--', 'src/main.tsx')
  expect.soft(readBuildInfo(fixture, {}), 'staged source').toEqual(versionOnly)
})

it('allows local source archives but never fabricates a commit, date or remote', async () => {
  const { readBuildInfo } = await import('./build-info.mjs')
  const root = sourceArchive('1.2.3-beta.1')
  expect(readBuildInfo(root, {})).toEqual({
    name: pkg.name, version: '1.2.3-beta.1', channel: 'prerelease', commit: '', sourceTime: '', repository: '',
  })
  expect(() => readBuildInfo(root, { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'owner/theme' })).toThrow(/commit/i)
})

it.each([
  ['1.0.0', '1.0.1'],
  ['not-a-version', 'not-a-version'],
  ['1.0.0-beta.01', '1.0.0-beta.01'],
])('rejects an invalid package or lock version (%s, %s)', async (version, locked) => {
  const { readBuildInfo } = await import('./build-info.mjs')
  expect(() => readBuildInfo(sourceArchive(version, locked), {})).toThrow(/version/i)
})
