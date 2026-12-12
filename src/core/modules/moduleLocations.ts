import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Where module sources live.
 *
 * The core module is part of Vector and ships inside this repository at
 * `modules/core`. It is resolved from this file's own location, so it does not
 * depend on the working directory: `src/core/modules` (source) and
 * `dist/core/modules` (compiled) are both three levels below the application root.
 *
 * Domain modules are not part of Vector. Each is its own repository named
 * `vector-module-<moduleId>` and is installed into a running instance.
 */

/** Directory-name prefix of a domain module repository. */
export const MODULE_REPOSITORY_PREFIX = 'vector-module-';

/** The core module directory shipped with this Vector installation. */
export function coreModuleRoot(): string {
  return fileURLToPath(new URL('../../../modules/core', import.meta.url));
}

/** The module id a source directory is named for: `vector-module-habits` and `habits` both mean `habits`. */
export function moduleIdForDirectory(directory: string): string {
  const name = basename(resolve(directory));
  return name.startsWith(MODULE_REPOSITORY_PREFIX) ? name.slice(MODULE_REPOSITORY_PREFIX.length) : name;
}
