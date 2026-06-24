/**
 * Runtime singleton management via globalThis.
 *
 * One runtime corresponds to one Pi process. The singleton survives
 * /reload because it is stored in globalThis keyed by a well-known symbol.
 */

import type { HeadroomSessionRuntime } from "./session-runtime.js";

const RUNTIME_SYMBOL = Symbol.for("pi-headroom.session-runtime");

interface GlobalWithRuntime {
  [RUNTIME_SYMBOL]?: HeadroomSessionRuntime;
}

/**
 * Get the existing runtime or create a new one using the provided factory.
 *
 * Rules:
 * - If a runtime exists and its ownerPid matches process.pid, return it.
 * - If no runtime exists, call the factory and store the result.
 * - Never create a second runtime during /reload.
 */
export function getOrCreateSessionRuntime(
  factory: () => HeadroomSessionRuntime,
): HeadroomSessionRuntime {
  const g = globalThis as GlobalWithRuntime;
  const existing = g[RUNTIME_SYMBOL];

  if (existing && existing.ownerPid === process.pid) {
    return existing;
  }

  const runtime = factory();
  g[RUNTIME_SYMBOL] = runtime;
  return runtime;
}

/**
 * Remove the runtime from globalThis after it has been fully stopped.
 * Only removes if the stored runtime matches the one passed in.
 */
export function removeSessionRuntime(
  runtime: HeadroomSessionRuntime,
): void {
  const g = globalThis as GlobalWithRuntime;
  if (g[RUNTIME_SYMBOL] === runtime) {
    g[RUNTIME_SYMBOL] = undefined;
  }
}
