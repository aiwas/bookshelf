import { spawnSync } from 'node:child_process'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'

const { cwd, tool_input } = JSON.parse(readFileSync(0, 'utf8'))
const root = realpathSync(process.cwd())
const files = new Set()

// Deletions have no file to check. For a move, use the destination.
for (const [, name] of (tool_input?.command ?? '').matchAll(
  /^\*\*\* (?:Add File|Update File|Move to): (.+)$/gm,
)) {
  const path = resolve(cwd, name)
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) continue

  const file = relative(root, realpathSync(path))
  if (!isAbsolute(file) && file !== '..' && !file.startsWith(`..${sep}`)) {
    files.add(`./${file}`)
  }
}

const paths = [...files]
const checks = [
  ['format:check', paths],
  ['lint', paths.filter((file) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(file))],
]
const failures = []

for (const [script, targets] of checks) {
  if (targets.length === 0) continue

  const args = ['run', '--silent', script, '--', '--no-error-on-unmatched-pattern', '--']
  const result = spawnSync('npm', [...args, ...targets], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (result.error || result.status !== 0) {
    const output = result.error?.message ?? `${result.stdout}${result.stderr}`.trim()
    failures.push(
      `npm run ${script}\n${output || `Process exited with ${result.signal ?? result.status}`}`,
    )
  }
}

if (failures.length > 0) {
  console.log(
    JSON.stringify({
      systemMessage: 'Oxfmt or Oxlint reported issues in the edited files.',
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext: failures.join('\n\n'),
      },
    }),
  )
}
