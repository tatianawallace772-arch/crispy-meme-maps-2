import { spawnSync } from 'node:child_process'

for (const suite of ['logic', 'ui']) {
  const build = spawnSync('node', ['tests/build.mjs', suite], { stdio: 'inherit' })
  if (build.status !== 0) process.exit(build.status ?? 1)
  const run = spawnSync('node', [`tests/.out/${suite === 'logic' ? 'logic' : 'ui'}.mjs`], { stdio: 'inherit' })
  if (run.status !== 0) process.exit(run.status ?? 1)
}
console.log('\nAll test suites passed.')
