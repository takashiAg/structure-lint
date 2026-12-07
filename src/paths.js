/**
 * Small path helpers shared by config discovery and the layout check. All
 * paths are repository-relative POSIX paths without a leading slash.
 */

/**
 * Resolve a config-relative path against the directory containing the config.
 *
 * @param {string} directory repository-relative directory ('' for the check root)
 * @param {string} relative
 * @returns {string}
 */
export function resolveConfigPath(directory, relative) {
  return directory === '' ? relative : `${directory}/${relative}`;
}

/**
 * @param {string} candidate
 * @param {string} base
 * @returns {boolean} true when `candidate` is `base` or inside it.
 */
export function isWithin(candidate, base) {
  return candidate === base || candidate.startsWith(`${base}/`);
}

/**
 * @param {string} directory
 * @returns {number}
 */
export function directoryDepth(directory) {
  return directory === '' ? 0 : directory.split('/').length;
}
