const { promisify } = require('util')
const { exec } = require('child_process')
const { getGitRoot } = require('./getGitRoot')
const terminalSize = require('./utils/term-size')
const execAsync = promisify(exec)

/**
 * Strip ANSI escape codes from a string
 */
function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, '')
}

/**
 * Calculate the longest line length in a diff
 */
function getLongestLineLength(diff) {
  const lines = diff.split('\n')
  let maxLength = 0

  for (const line of lines) {
    // Skip diff headers
    if (line.startsWith('diff --git') ||
        line.startsWith('index ') ||
        line.startsWith('---') ||
        line.startsWith('+++')) {
      continue
    }

    let contentToMeasure = line

    // For hunk headers (@@), extract the code context after the second @@
    if (line.startsWith('@@')) {
      const secondAtIndex = line.indexOf('@@', 2)
      if (secondAtIndex !== -1) {
        contentToMeasure = line.slice(secondAtIndex + 2)
      }
    } else {
      // Get actual content (skip the leading space/+/-)
      contentToMeasure = line.slice(1)
    }

    const cleanContent = stripAnsi(contentToMeasure)

    if (cleanContent.length > maxLength) {
      maxLength = cleanContent.length
    }
  }

  return maxLength
}

/**
 * @typedef {Object} FormattedDiffResult
 * @property {string} formatted - Terminal-formatted diff with colors
 * @property {string} raw - Raw unified diff from git
 */

/**
 * Get formatted diff for a specific file
 * @param {Object} options - Options for getting formatted diff
 * @param {string} options.filePath - Relative path from git root
 * @param {string} [options.gitRootDir] - Absolute path to git root directory (defaults to detected git root)
 * @param {string} [options.cwd] - Working directory for git commands (defaults to process.cwd())
 * @param {string} [options.baseBranch='master'] - Base branch to compare against
 * @param {boolean} [options.shrinkToLongestLine=false] - Auto-calculate width based on longest line
 * @param {number} [options.leftMargin=0] - Number of spaces to add to the left of each line
 * @param {number} [options.width=140] - Width of the diff output (ignored if shrinkToLongestLine is true)
 * @param {boolean} [options.hideHeader=false] - Remove the file path header from the diff
 * @param {boolean} [options.hideFileHeader=false] - Hide file header (passed to formatDiff)
 * @param {boolean} [options.hideHeaderTopLine=false] - Hide header top line (passed to formatDiff)
 * @param {boolean} [options.disableDefaultBackground=false] - Disable default background colors (passed to formatDiff)
 * @param {boolean} [options.returnRaw=false] - Return both formatted and raw diff
 * @param {string} [options.rawDiff] - The file's diff when the caller already has it: exactly what
 *   `git diff <baseBranch> --ignore-cr-at-eol -- "<filePath>"` prints ('' for no diff). No git process is
 *   started then, so a caller that reads many files' diffs with one git command can skip one shell and one
 *   git per file.
 * @returns {Promise<string | FormattedDiffResult | null>} Formatted diff string, or {formatted, raw} if returnRaw, or null if no diff
 */
async function getFormattedDiff({
  filePath,
  gitRootDir,
  cwd,
  baseBranch = 'master',
  shrinkToLongestLine = false,
  leftMargin = 0,
  width = 140,
  hideHeader = false,
  hideFileHeader = false,
  hideHeaderTopLine = false,
  disableDefaultBackground = false,
  returnRaw = false,
  rawDiff
}) {
  try {
    const { formatDiff } = await import('@davidwells/git-split-diffs')

    if (!gitRootDir) {
      gitRootDir = await getGitRoot(cwd)
    }

    // Get the diff for this specific file, unless the caller already read it
    const diff = rawDiff !== undefined
      ? rawDiff
      : (await execAsync(`git diff ${baseBranch} --ignore-cr-at-eol -- "${filePath}"`, {
        cwd: gitRootDir
      })).stdout

    if (!diff) {
      return null
    }

    // Calculate width if shrinkToLongestLine is enabled
    let diffWidth = width
    if (shrinkToLongestLine) {
      const longestLine = getLongestLineLength(diff)
      diffWidth = longestLine + 25
    }

    // TODO cache this value
    const terminalWidth = terminalSize()
    let maxWidth = Math.min(terminalWidth.columns, diffWidth)

    if (leftMargin > 0) {
      maxWidth = maxWidth - leftMargin
    }

    // Format the diff with git-split-diffs
    let formatted = await formatDiff(diff, {
      trimLastEmptyLine: true,
      width: maxWidth,
      minLineWidth: 80,
      wrapLines: false,
      highlightLineChanges: true,
      themeName: 'dark',
      gitRootDir,
      hideFileHeader,
      hideHeaderTopLine,
      disableDefaultBackground,
    })

    // Remove header if hideHeader is true
    if (hideHeader) {
      const lines = formatted.split('\n')
      // Skip first 3 lines (separator, file path with ■■, separator)
      formatted = lines.slice(3).join('\n')
    }

    // Add left margin if specified
    if (leftMargin > 0) {
      const margin = ' '.repeat(leftMargin)
      formatted = formatted.split('\n').map(line => margin + line).join('\n')
    }

    if (returnRaw) {
      return { formatted, raw: diff }
    }
    return formatted
  } catch (err) {
    console.error(`Error formatting diff for ${filePath}:`, err.message)
    return null
  }
}

module.exports = {
  getFormattedDiff
}
