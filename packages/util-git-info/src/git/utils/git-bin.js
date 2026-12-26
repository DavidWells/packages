// The git executable to spawn without a shell
const fs = require('fs')
const path = require('path')

/**
 * The file to pass to spawn/execFile for `git`: the absolute path of the git that a PATH
 * search finds right now, or the bare name when that search is better left to the OS.
 *
 * Given a bare name, libuv on macOS finds the executable by calling posix_spawn once per
 * PATH entry until one works, inside the parent: about 0.8 ms of blocked event loop per
 * spawn when git sits behind a dozen entries. Looking the entries up with stat first costs
 * microseconds, and a path with a slash skips the search.
 *
 * The lookup walks PATH in order, like execvp: the first entry holding an executable
 * regular file named `git` wins. It answers `git` (search as before) on Windows (PATHEXT),
 * when PATH is unset (the OS default path applies), when an empty or relative entry comes
 * before a hit (those resolve from the child's working directory), and when nothing is found
 * (the spawn then fails with the same ENOENT as before).
 * @param {Record<string, string | undefined>} [env] - Environment the child will run with
 * @param {string} [platform]
 * @returns {string}
 */
function gitBin(env = process.env, platform = process.platform) {
  const searchPath = env.PATH
  if (platform === 'win32' || !searchPath) return 'git'
  for (const dir of searchPath.split(':')) {
    if (!path.isAbsolute(dir)) return 'git'
    const candidate = `${dir}/git`
    try {
      const stat = fs.statSync(candidate, { throwIfNoEntry: false })
      if (stat && stat.isFile()) {
        fs.accessSync(candidate, fs.constants.X_OK)
        return candidate
      }
    } catch (err) {
      // Not usable from this entry (no permission, not a directory): execvp moves on too
    }
  }
  return 'git'
}

module.exports = { gitBin }
