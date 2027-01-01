import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// The package version is SemVer. Numeric prerelease identifiers cannot have leading zeros.
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/

export function readBuildInfo(root, env = process.env) {
  const read = file => JSON.parse(readFileSync(join(root, file), 'utf8'))
  const { name, version } = read('package.json')
  const lock = read('package-lock.json')
  const match = typeof version === 'string' && semver.exec(version)
  if (!match || match[4]?.split('.').some(part => /^0\d+$/.test(part)) ||
      version !== lock.version || version !== lock.packages?.['']?.version) {
    throw new Error('Invalid package version or inconsistent package-lock.json version')
  }
  const release = { name, version, channel: match[4] ? 'prerelease' : 'stable' }

  // Never pick up the parent repository of an unpacked source archive.
  function git(...args) {
    if (!existsSync(join(root, '.git'))) return null
    try {
      return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      return null
    }
  }
  if (env.GITHUB_ACTIONS !== 'true' && git(
    '--no-optional-locks', 'status', '--porcelain=v1', '--untracked-files=all', '--',
    'src', 'scripts', 'index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json',
  ) !== '') {
    return { ...release, commit: '', sourceTime: '', repository: '' }
  }
  const [commit, date] = (git('show', '-s', '--format=%H %ct', 'HEAD') ?? '').split(' ')
  const sourceTime = date ? new Date(Number(date) * 1000).toISOString() : ''
  let repository = ''
  if (env.GITHUB_ACTIONS === 'true') {
    if (!/^[a-f0-9]{40}$/.test(commit) || commit !== env.GITHUB_SHA || !sourceTime) {
      throw new Error('Missing or mismatched GitHub Actions source commit')
    }
    if (!/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(env.GITHUB_REPOSITORY || '')) {
      throw new Error('Invalid GitHub repository')
    }
    repository = env.GITHUB_REPOSITORY
  } else if (commit && /^(?:https:\/\/github\.com\/|git@github\.com:)Sa3ura\/cfsm-theme-glyphscape(?:\.git)?$/i.test(git('config', '--get', 'remote.origin.url') ?? '')) {
    // Local remotes can be private. Only identify the known public project.
    repository = 'Sa3ura/cfsm-theme-glyphscape'
  }
  return { ...release, commit, sourceTime, repository }
}
