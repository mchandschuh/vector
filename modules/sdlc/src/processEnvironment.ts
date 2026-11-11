import process from 'node:process';

/** Preserve the host environment while keeping common executables discoverable. */
export function childProcessEnvironment(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const fallbackPath = process.platform === 'win32'
    ? 'C:\\Windows\\System32;C:\\Windows'
    : '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
  return { ...process.env, ...overrides, PATH: overrides.PATH ?? process.env.PATH ?? fallbackPath };
}