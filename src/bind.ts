import pathKey from 'env-path-key';
import Module from 'module';
import { loadModuleSync } from 'module-compat';
import { type SpawnOptions, spawnOptions } from 'node-version-utils';
import semver from 'semver';

import resolveVersion from './lib/resolve-version.ts';
import type { BindOptions, BoundAsyncCaller, CallerCallback } from './types.ts';

// `node -e`, `node -p` and stdin scripts define require and __filename as globals, so a typeof check alone
// sends the ESM build down the CJS branch there; only the CJS build has module-scoped bindings that differ from the globals.
const _require = typeof require !== 'undefined' && require !== global.require ? require : Module.createRequire(import.meta.url);
const SLEEP_MS = 60;

/**
 * Create a bound async caller for a specific version and worker.
 * Looks up the execPath ONCE on first call (lazy) and caches it.
 *
 * @param version - Semver constraint ('>0.12', '>=18', '^16') or exact ('v18.0.0')
 * @param workerPath - Path to the file to execute
 * @param options - Execution options
 * @returns A function that calls the worker with callback or Promise
 */
let functionExec: ((...args: unknown[]) => unknown) | null = null;
export default function bind(version: string, workerPath: string, options?: BindOptions): BoundAsyncCaller {
  const opts = options || {};
  const callbacks = opts.callbacks;
  const useSpawnOptions = opts.spawnOptions !== false; // default true
  const env = opts.env || process.env;
  const moduleType = opts.moduleType || 'auto';
  const interop = opts.interop || 'default';

  let initialized = false;
  let currentSatisfies: boolean;
  let cachedExecPath: string | null = null;
  let cachedInstallPath: string | null = null;

  return function boundAsyncCaller(...args: unknown[]): unknown {
    // Detect callback vs Promise mode (Node convention)
    const lastArg = args[args.length - 1];
    const isCallbackMode = typeof lastArg === 'function';
    const callback = isCallbackMode ? (args.pop() as CallerCallback) : null;

    const execute = (): unknown => {
      // Initialize on first call
      if (!initialized) {
        currentSatisfies = version === process.version || semver.satisfies(process.version, version);
        if (!currentSatisfies) {
          const resolved = resolveVersion(version, { env: opts.env });
          cachedExecPath = resolved.execPath;
          cachedInstallPath = resolved.installPath;
        }
        initialized = true;
      }

      // Local execution - current process satisfies version
      if (currentSatisfies) {
        // If worker uses callbacks, we need function-exec-sync to convert to sync
        if (callbacks) {
          const PATH_KEY = pathKey();
          if (opts.env && !opts.env[PATH_KEY]) {
            throw new Error(`node-version-call-local: options.env missing required ${PATH_KEY}`);
          }
          if (!functionExec) functionExec = _require('function-exec-sync');
          const execOptions = { execPath: process.execPath, sleep: SLEEP_MS, callbacks, env, moduleType, interop };
          return functionExec?.(execOptions as unknown, workerPath, ...args);
        }
        // Use loadModuleSync for ESM support
        const fn = loadModuleSync(workerPath, { moduleType, interop });
        return typeof fn === 'function' ? fn.apply(null, args) : fn;
      }

      // Remote execution - spawn child process
      if (!functionExec) functionExec = _require('function-exec-sync');

      if (useSpawnOptions) {
        const execOptions = spawnOptions(cachedInstallPath as string, { execPath: cachedExecPath as string, sleep: SLEEP_MS, callbacks, env, moduleType, interop } as SpawnOptions);
        return functionExec?.(execOptions as unknown, workerPath, ...args);
      }

      const execOptions = { execPath: cachedExecPath as string, sleep: SLEEP_MS, callbacks, env, moduleType, interop };
      return functionExec?.(execOptions as unknown, workerPath, ...args);
    };

    const worker = (execute: () => unknown, cb: (err: unknown, result?: unknown) => void) => {
      try {
        const result = execute();
        cb(null, result);
      } catch (err) {
        cb(err);
      }
    };

    if (callback) return worker(execute, callback);
    return new Promise((resolve, reject) => worker(execute, (err, result) => (err ? reject(err) : resolve(result))));
  };
}
