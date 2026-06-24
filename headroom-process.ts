/**
 * Headroom process spawning and health checking.
 *
 * Spawns a single Headroom child process and polls its health endpoint
 * until it becomes ready or times out.
 */

import type { ChildProcess } from "node:child_process";
import { openSync } from "node:fs";
import crossSpawn from "cross-spawn";
import type {
  SpawnedHeadroomProcess,
  SpawnHeadroomOptions,
} from "./types.js";

/**
 * Spawn a Headroom child process.
 *
 * Uses cross-spawn for Windows .cmd/.exe compatibility.
 * The child is NOT detached — Pi remains the owner of the process tree.
 */
export function spawnHeadroomProcess(
  options: SpawnHeadroomOptions,
): SpawnedHeadroomProcess {
  const { command, cwd, port, logFile, env, args } = options;

  // Open log file for writing
  const logFd = openSync(logFile, "a");

  const child = crossSpawn(command, args, {
    cwd,
    env,
    windowsHide: true,
    detached: false,
    stdio: ["ignore", logFd, logFd],
  });

  if (!child.pid) {
    throw new Error(
      `Failed to spawn Headroom: ${command} ${args.join(" ")}`,
    );
  }

  return {
    pid: child.pid,
    child,
    port,
  };
}

/**
 * Poll Headroom health endpoint until ready or timeout.
 *
 * Algorithm:
 * 1. Start polling after initialDelayMs.
 * 2. Increase interval gradually up to maxIntervalMs.
 * 3. On each step: check child alive + health request.
 * 4. If healthy, return.
 * 5. If timeout, throw error with log path.
 */
export async function waitForHeadroomReady(
  port: number,
  child: ChildProcess,
  timeoutMs: number,
  initialDelayMs: number,
  maxIntervalMs: number,
  logFile: string,
): Promise<void> {
  const startedAt = Date.now();
  let interval = initialDelayMs;

  // Initial delay
  await sleep(initialDelayMs);

  while (Date.now() - startedAt < timeoutMs) {
    // Check if child has exited
    if (child.exitCode !== null || child.killed) {
      throw new Error(
        `Headroom process exited unexpectedly (code: ${child.exitCode}). Log: ${logFile}`,
      );
    }

    // Health check
    const healthy = await probeHealth(port);
    if (healthy) return;

    // Wait and increase interval
    await sleep(interval);
    interval = Math.min(interval * 1.5, maxIntervalMs);
  }

  throw new Error(
    `Headroom did not become ready within ${timeoutMs}ms. Log: ${logFile}`,
  );
}

/**
 * Probe Headroom health endpoint.
 */
async function probeHealth(port: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2_000);

  try {
    for (const path of ["/livez", "/readyz", "/health"]) {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method: "GET",
        signal: controller.signal,
      });
      if (response.ok) return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
