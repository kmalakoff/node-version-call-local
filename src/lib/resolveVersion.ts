import Module from 'module';
import type { satisfiesSemverSyncOptions } from 'node-exec-path';
import path from 'path';

// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const _require = typeof require !== 'undefined' && require !== global.require ? require : Module.createRequire(import.meta.url);
const isWindows = process.platform === 'win32' || /^(msys|cygwin)$/.test(process.env.OSTYPE || '');

let satisfiesSemverSync: ((version: string, options?: satisfiesSemverSyncOptions) => string | null) | null = null;

export type ResolvedVersion = { execPath: string; installPath: string };
export type ResolveOptions = { env?: NodeJS.ProcessEnv };

export default function resolveVersion(version: string, options?: ResolveOptions): ResolvedVersion {
  if (!satisfiesSemverSync) satisfiesSemverSync = _require('node-exec-path').satisfiesSemverSync;
  const opts = options?.env ? { env: options.env } : {};
  const execPath = satisfiesSemverSync?.(version, opts);
  if (!execPath) throw new Error(`node-version-call-local: No Node matching "${version}" found in PATH`);
  const installPath = isWindows ? path.join(execPath, '..') : path.join(execPath, '..', '..');
  return { execPath, installPath };
}
