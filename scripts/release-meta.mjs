import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

function validate({ version, publishedAt }) {
  if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error('Expected a stable X.Y.Z version')
  }
  if (typeof publishedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(publishedAt) ||
      new Date(publishedAt).toISOString() !== publishedAt.replace('Z', '.000Z')) {
    throw new Error('Invalid release publication time')
  }
  return version.split('.').map(BigInt)
}

export function nextReleaseMeta(release, current) {
  if (release.draft === true || release.prerelease === true) return null
  if (release.draft !== false || release.prerelease !== false || !release.tag_name?.startsWith('v')) {
    throw new Error('Expected a published release with a v-prefixed version')
  }
  const next = { version: release.tag_name.slice(1), publishedAt: release.published_at }
  const parts = validate(next)
  if (current === undefined) return next

  const previous = validate(current)
  const index = parts.findIndex((part, i) => part !== previous[i])
  if (index === -1) return null
  if (parts[index] < previous[index]) throw new Error('Refusing to downgrade release metadata')
  return next
}

// Read GitHub's latest release from stdin. Empty output means no change.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const current = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : undefined
  const next = nextReleaseMeta(JSON.parse(readFileSync(0, 'utf8')), current)
  if (next) console.log(JSON.stringify(next, null, 2))
}
