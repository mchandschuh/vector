import { existsSync, readdirSync, statSync } from 'node:fs';
import { resolve, delimiter } from 'node:path';
import { pathToFileURL } from 'node:url';
import { VdbErrorCode } from '../contracts/ErrorMapper.js';
import type { VdbCommandModule } from '../contracts/VdbCommandModule.js';

export class CustomCommandModuleError extends Error {
  readonly code = VdbErrorCode.COMMAND_ERROR;
  readonly details: { path: string; reason: string };
  constructor(path: string, reason: string) {
    super(`Invalid custom command module '${path}': ${reason}`);
    this.name = 'CustomCommandModuleError';
    this.details = { path, reason };
  }
}

function commandFiles(path: string): string[] {
  if (!existsSync(path)) throw new CustomCommandModuleError(path, 'path does not exist');
  const entries = readdirSync(path, { withFileTypes: true });
  return entries.sort((left, right) => left.name.localeCompare(right.name)).flatMap((entry) => {
    const child = resolve(path, entry.name);
    if (entry.isDirectory()) return commandFiles(child);
    return entry.isFile() && /\.command\.(?:[cm]?js|ts)$/.test(entry.name) ? [child] : [];
  });
}

function isCommandModule(value: unknown): value is VdbCommandModule {
  return typeof value === 'object' && value !== null && 'name' in value && 'command' in value && 'apiVersion' in value;
}

/** Load external `.command.js`/`.command.mjs`/`.command.ts` modules from VDB_COMMAND_PATHS. */
export async function loadCustomCommandModules(
  paths = process.env.VDB_COMMAND_PATHS,
  registeredNames: Iterable<string> = []
): Promise<VdbCommandModule[]> {
  if (!paths?.trim()) return [];
  const loaded: VdbCommandModule[] = [];
  const names = new Set(registeredNames);
  for (const configuredPath of paths.split(delimiter).map((path) => path.trim()).filter(Boolean)) {
    const absolute = resolve(configuredPath);
    if (!existsSync(absolute)) throw new CustomCommandModuleError(absolute, 'path does not exist');
    const files = statSync(absolute).isDirectory()
      ? commandFiles(absolute)
      : /\.command\.(?:[cm]?js|ts)$/.test(absolute)
        ? [absolute]
        : (() => { throw new CustomCommandModuleError(absolute, 'file must end in .command.js, .command.mjs, or .command.ts'); })();
    for (const file of files) {
      let imported: Record<string, unknown>;
      try { imported = await import(pathToFileURL(file).href) as Record<string, unknown>; }
      catch (error) { throw new CustomCommandModuleError(file, error instanceof Error ? error.message : String(error)); }
      const candidates = Object.values(imported).filter(isCommandModule);
      if (candidates.length === 0) throw new CustomCommandModuleError(file, 'no VdbCommandModule export found');
      for (const module of candidates) {
        if (module.apiVersion !== 1) throw new CustomCommandModuleError(file, `unsupported apiVersion '${String(module.apiVersion)}'`);
        if (!module.name.trim() || !module.command.trim()) throw new CustomCommandModuleError(file, 'name and command must be non-empty strings');
        if (names.has(module.name)) throw new CustomCommandModuleError(file, `command name '${module.name}' conflicts with an already registered module`);
        if (!module.inputSchema) throw new CustomCommandModuleError(file, `command '${module.name}' must declare inputSchema for runner-level command-file validation`);
        names.add(module.name);
        loaded.push({ ...module, moduleSource: 'custom', modulePath: file, supportsCommandFile: true });
      }
    }
  }
  return loaded;
}