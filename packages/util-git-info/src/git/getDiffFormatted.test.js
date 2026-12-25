// getFormattedDiff with a diff the caller already read (rawDiff)
const { test } = require('uvu')
const assert = require('uvu/assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
const { getFormattedDiff } = require('./getDiffFormatted')

/** A repository with one commit on `master` and uncommitted edits to two files. */
function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-er-done-diff-'))
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
  git('init', '-q', '-b', 'master')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'Test')
  git('config', 'commit.gpgsign', 'false')
  fs.mkdirSync(path.join(dir, 'src'))
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'const a = 1\nmodule.exports = a\n')
  fs.writeFileSync(path.join(dir, 'b file.json'), '{\n  "b": 1\n}\n')
  fs.writeFileSync(path.join(dir, 'same.txt'), 'unchanged\n')
  git('add', '.')
  git('commit', '-q', '-m', 'first')
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'const a = 2\nconst b = "日本語"\nmodule.exports = { a, b }\n')
  fs.writeFileSync(path.join(dir, 'b file.json'), '{\n  "b": 2\n}\n')
  return { dir, git }
}

const variants = [
  { returnRaw: true },
  { returnRaw: false },
  { returnRaw: true, width: 100, hideFileHeader: true, hideHeaderTopLine: true, disableDefaultBackground: true },
  { returnRaw: true, shrinkToLongestLine: true, leftMargin: 2, hideHeader: true },
]

test('rawDiff gives the result the git command gives', async () => {
  const { dir, git } = makeRepo()
  try {
    for (const filePath of ['src/a.js', 'b file.json']) {
      const rawDiff = git('diff', 'master', '--ignore-cr-at-eol', '--', filePath)
      assert.ok(rawDiff.startsWith('diff --git '), 'fixture has a diff')
      for (const options of variants) {
        const expected = await getFormattedDiff({ filePath, gitRootDir: dir, baseBranch: 'master', ...options })
        const actual = await getFormattedDiff({ filePath, gitRootDir: dir, baseBranch: 'master', ...options, rawDiff })
        assert.ok(expected, 'the git command produced a diff')
        assert.equal(actual, expected)
        if (options.returnRaw) assert.is(actual.raw, rawDiff)
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('an empty rawDiff is "no diff", like empty git output', async () => {
  const { dir } = makeRepo()
  try {
    const expected = await getFormattedDiff({ filePath: 'same.txt', gitRootDir: dir, baseBranch: 'master', returnRaw: true })
    const actual = await getFormattedDiff({ filePath: 'same.txt', gitRootDir: dir, baseBranch: 'master', returnRaw: true, rawDiff: '' })
    assert.is(expected, null)
    assert.is(actual, null)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('with rawDiff no git command runs', async () => {
  const { dir, git } = makeRepo()
  try {
    const rawDiff = git('diff', 'master', '--ignore-cr-at-eol', '--', 'src/a.js')
    const expected = await getFormattedDiff({ filePath: 'src/a.js', gitRootDir: dir, baseBranch: 'master', returnRaw: true })
    // a base that does not exist and a directory that is not a repository: the command would fail
    const originalError = console.error
    const errors = []
    console.error = (...args) => errors.push(args)
    let withRaw, withoutRaw
    try {
      withRaw = await getFormattedDiff({ filePath: 'src/a.js', gitRootDir: os.tmpdir(), baseBranch: 'no-such-ref', returnRaw: true, rawDiff })
      withoutRaw = await getFormattedDiff({ filePath: 'src/a.js', gitRootDir: dir, baseBranch: 'no-such-ref', returnRaw: true })
    } finally {
      console.error = originalError
    }
    assert.is(withoutRaw, null, 'the git command fails for a missing ref')
    assert.is(errors.length, 1)
    assert.is(withRaw.raw, rawDiff)
    // links hold the git root, so compare without them
    const strip = (s) => s.replace(/\x1b\]8;;[^\x1b\x07]*(\x1b\\|\x07)/g, '')
    assert.is(strip(withRaw.formatted), strip(expected.formatted))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test.run()
