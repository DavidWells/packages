// gitBin must name the same executable a PATH search for `git` would run
const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { test } = require('uvu')
const assert = require('uvu/assert')
const { gitBin } = require('./git-bin')

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-bin-')))
const dir = (name) => {
  const full = path.join(tmp, name)
  fs.mkdirSync(full, { recursive: true })
  return full
}
const empty = dir('empty')
const withGit = dir('with-git')
const withGitToo = dir('with-git-too')
const gitIsDirectory = dir('git-is-directory')
const gitNotExecutable = dir('git-not-executable')
fs.writeFileSync(path.join(withGit, 'git'), '#!/bin/sh\necho first\n', { mode: 0o755 })
fs.writeFileSync(path.join(withGitToo, 'git'), '#!/bin/sh\necho second\n', { mode: 0o755 })
fs.mkdirSync(path.join(gitIsDirectory, 'git'))
fs.writeFileSync(path.join(gitNotExecutable, 'git'), '#!/bin/sh\necho no\n', { mode: 0o644 })

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }))

test('first PATH entry with an executable git file wins', () => {
  assert.is(gitBin({ PATH: [empty, withGit, withGitToo].join(':') }, 'linux'), `${withGit}/git`)
  assert.is(gitBin({ PATH: [withGitToo, withGit].join(':') }, 'darwin'), `${withGitToo}/git`)
})

test('skips entries a PATH search skips: missing dir, directory named git, file without x bit', () => {
  const searchPath = [path.join(tmp, 'missing'), gitIsDirectory, gitNotExecutable, withGit].join(':')
  assert.is(gitBin({ PATH: searchPath }, 'linux'), `${withGit}/git`)
})

test('leaves the search to the OS: Windows, no PATH, nothing found, relative or empty entry before a hit', () => {
  assert.is(gitBin({ PATH: withGit }, 'win32'), 'git')
  assert.is(gitBin({}, 'linux'), 'git')
  assert.is(gitBin({ PATH: '' }, 'linux'), 'git')
  assert.is(gitBin({ PATH: [empty, gitIsDirectory].join(':') }, 'linux'), 'git')
  assert.is(gitBin({ PATH: ['relative/bin', withGit].join(':') }, 'linux'), 'git')
  assert.is(gitBin({ PATH: ['', withGit].join(':') }, 'linux'), 'git')
  // After a hit, later entries are never reached
  assert.is(gitBin({ PATH: [withGit, '', 'relative/bin'].join(':') }, 'linux'), `${withGit}/git`)
})

test('looks again on every call: a git that appears earlier on PATH is picked up', () => {
  const late = dir('late')
  const searchPath = [late, withGit].join(':')
  assert.is(gitBin({ PATH: searchPath }, 'linux'), `${withGit}/git`)
  fs.writeFileSync(path.join(late, 'git'), '#!/bin/sh\necho late\n', { mode: 0o755 })
  assert.is(gitBin({ PATH: searchPath }, 'linux'), `${late}/git`)
})

if (process.platform !== 'win32') {
  test('names the executable the OS search runs, for fixture PATHs and the real one', () => {
    const searchPaths = [
      [empty, withGit, withGitToo].join(':'),
      [path.join(tmp, 'missing'), gitIsDirectory, gitNotExecutable, withGitToo, withGit].join(':'),
    ]
    for (const searchPath of searchPaths) {
      const env = { ...process.env, PATH: searchPath }
      const byName = execFileSync('git', [], { env, encoding: 'utf8' })
      assert.is(execFileSync(gitBin(env), [], { env, encoding: 'utf8' }), byName)
    }
    const byName = execFileSync('git', ['--exec-path'], { encoding: 'utf8' })
    assert.is(execFileSync(gitBin(), ['--exec-path'], { encoding: 'utf8' }), byName)
  })
}

test.run()
