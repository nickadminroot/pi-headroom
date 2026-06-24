/**
 * Windows process tree termination utilities.
 *
 * Uses child.kill() for graceful shutdown, then falls back to
 * taskkill.exe /T /F for forceful tree termination.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Terminate a process tree on Windows.
 *
 * Sequence:
 * 1. Attempt graceful child.kill().
 * 2. Wait up to gracefulTimeoutMs.
 * 3. If the process still exists, run taskkill /PID /T /F.
 * 4. "process not found" errors are treated as success.
 */
export async function terminateProcessTreeWindows(
  pid: number,
  gracefulTimeoutMs: number,
): Promise<void> {
  if (pid <= 0) return;

  // Check if process exists first
  if (!isProcessAlive(pid)) return;

  // Graceful kill attempt
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // Process may have already exited
    if (!isProcessAlive(pid)) return;
  }

  // Wait for graceful shutdown
  await new Promise<void>((resolve) => setTimeout(resolve, gracefulTimeoutMs));

  if (!isProcessAlive(pid)) return;

  // Force kill with taskkill
  try {
    await execFileAsync("taskkill.exe", [
      "/PID",
      String(pid),
      "/T",
      "/F",
    ]);
  } catch (err: unknown) {
    // "process not found" (exit code 128) is treated as success
    const stderr = (err as { stderr?: string }).stderr ?? "";
    if (stderr.includes("not found") || stderr.includes("NOTFOUND")) {
      return;
    }
    // Also treat exit code 128 as success
    const exitCode = (err as { code?: number }).code;
    if (exitCode === 128) return;
    // Re-throw unexpected errors
    throw err;
  }
}

/**
 * Check if a process with the given PID is alive.
 * On Windows, process.kill(pid, 0) works as an existence check.
 */
export function isProcessAlive(pid: number): boolean {
  if (pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
