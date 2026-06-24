/**
 * HeadroomSessionRuntime — one Headroom process per Pi process.
 *
 * State machine:
 *   idle → starting → ready
 *   ready → stopping → stopped
 *   starting → failed
 *   ready → failed
 *   failed → starting (restart)
 *
 * Invariants:
 * - At most one child process at any time.
 * - Single-flight: concurrent ensureReady() calls do not spawn multiple processes.
 * - Same cwd → no restart. Different cwd → stop + restart.
 */

import type { ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync, renameSync, realpathSync } from "node:fs";
import { join, resolve, normalize } from "node:path";
import { homedir } from "node:os";
import type {
  HeadroomProcessInfo,
  HeadroomRuntimeOptions,
  HeadroomRuntimeState,
  SpawnedHeadroomProcess,
} from "./types.js";
import { createRuntimeId } from "./proxy-options.js";
import { allocateLoopbackPort } from "./port-allocation.js";
import { buildHeadroomArgs, buildHeadroomEnvironment } from "./proxy-options.js";
import { spawnHeadroomProcess, waitForHeadroomReady } from "./headroom-process.js";
import { terminateProcessTreeWindows } from "./windows-process.js";
import { DEFAULT_RUNTIME_OPTIONS } from "./types.js";

// ── State directory ──────────────────────────────────────────────

function getStateRoot(): string {
  const localAppData =
    process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
  return join(localAppData, "pi-headroom", "sessions");
}

function getSessionDir(runtimeId: string): string {
  return join(getStateRoot(), runtimeId);
}

function getSessionFile(runtimeId: string): string {
  return join(getSessionDir(runtimeId), "session.json");
}

function getLogFile(runtimeId: string): string {
  return join(getSessionDir(runtimeId), "headroom.log");
}

function ensureSessionDir(runtimeId: string): void {
  const dir = getSessionDir(runtimeId);
  mkdirSync(dir, { recursive: true });
}

function writeSessionMetadata(
  runtimeId: string,
  data: Record<string, unknown>,
): void {
  ensureSessionDir(runtimeId);
  const filePath = getSessionFile(runtimeId);
  const tmpPath = `${filePath}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  // Atomic rename
  renameSync(tmpPath, filePath);
}

// ── Headroom command resolution ──────────────────────────────────

async function resolveHeadroomCommand(): Promise<string> {
  const envCommand = process.env.PI_HEADROOM_COMMAND?.trim();
  if (envCommand) return envCommand;

  // Try where.exe headroom
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);

  try {
    const { stdout } = await execFileAsync("where.exe", ["headroom"]);
    const firstLine = stdout.trim().split("\n")[0]?.trim();
    if (firstLine) return firstLine;
  } catch {
    // headroom not on PATH
  }

  throw new Error(
    "Headroom command not found. Set PI_HEADROOM_COMMAND or install Headroom.",
  );
}

// ── Canonical path ───────────────────────────────────────────────

function canonicalizeWorkspacePath(inputPath: string): string {
  if (!inputPath) throw new Error("Workspace path must not be empty");

  let resolved = resolve(inputPath);

  try {
    resolved = realpathSync(resolved);
  } catch {
    // If realpath fails (e.g. path doesn't exist yet), use normalized path
  }

  return normalize(resolved);
}

function workspaceComparisonKey(canonicalPath: string): string {
  if (process.platform === "win32") {
    return canonicalPath.toLowerCase();
  }
  return canonicalPath;
}

// ── SessionRuntime class ─────────────────────────────────────────

export class HeadroomSessionRuntime {
  readonly ownerPid = process.pid;
  readonly runtimeId: string;

  private state: HeadroomRuntimeState = "idle";
  private child: ChildProcess | null = null;
  private processInfo: HeadroomProcessInfo | null = null;

  private readyPromise: Promise<void> | null = null;
  private stopPromise: Promise<void> | null = null;

  private currentCwd: string | null = null;
  private currentCwdKey: string | null = null;
  private automaticRestartTimes: number[] = [];
  private expectedExit = false;

  private options: HeadroomRuntimeOptions;
  private command: string | null = null;

  constructor(options?: Partial<HeadroomRuntimeOptions>) {
    this.runtimeId = createRuntimeId();
    this.options = { ...DEFAULT_RUNTIME_OPTIONS, ...options };
  }

  // ── Public API ─────────────────────────────────────────────

  getState(): HeadroomRuntimeState {
    return this.state;
  }

  getProcessInfo(): HeadroomProcessInfo | null {
    return this.processInfo;
  }

  getPort(): number | null {
    return this.processInfo?.port ?? null;
  }

  getCwd(): string | null {
    return this.currentCwd;
  }

  /**
   * Start Headroom without blocking.
   * Used on session_start for eager warmup.
   */
  async warmup(cwd: string): Promise<void> {
    const canonical = canonicalizeWorkspacePath(cwd);
    const canonicalKey = workspaceComparisonKey(canonical);

    // Already ready with same cwd
    if (this.state === "ready" && this.currentCwdKey === canonicalKey) {
      return;
    }

    // Already starting — return existing promise (single-flight)
    if (this.state === "starting" && this.readyPromise) {
      return this.readyPromise;
    }

    // If stopping, wait for stop to complete
    if (this.state === "stopping" && this.stopPromise) {
      await this.stopPromise;
    }

    this.readyPromise = this.startInternal(canonical, canonicalKey);

    try {
      await this.readyPromise;
    } finally {
      if (this.state !== "starting") {
        this.readyPromise = null;
      }
    }
  }

  /**
   * Ensure Headroom is ready. Blocks until ready.
   * Main entry point called by before_agent_start.
   */
  async ensureReady(cwd: string): Promise<void> {
    return this.warmup(cwd);
  }

  /**
   * Restart Headroom with a new cwd.
   */
  async restart(cwd: string, reason: string): Promise<void> {
    await this.stop(reason);
    this.automaticRestartTimes = []; // Clear restart limiter
    await this.warmup(cwd);
  }

  /**
   * Stop the current Headroom process.
   */
  async stop(reason: string): Promise<void> {
    if (this.state === "idle" || this.state === "stopped") {
      return;
    }

    // Single-flight stop
    if (this.stopPromise) {
      return this.stopPromise;
    }

    this.stopPromise = this.stopInternal(reason);

    try {
      await this.stopPromise;
    } finally {
      this.stopPromise = null;
    }
  }

  /**
   * Record a warmup error for logging.
   */
  recordWarmupError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `[pi-headroom] warmup failed: ${message} (runtime=${this.runtimeId})`,
    );
  }

  // ── Internal ───────────────────────────────────────────────

  private async startInternal(
    canonical: string,
    canonicalKey: string,
  ): Promise<void> {
    this.state = "starting";

    // Check restart limiter
    if (!this.canAutomaticallyRestart()) {
      this.state = "failed";
      throw new Error(
        `Headroom restart limit reached (${this.options.maximumAutomaticRestarts} in ` +
        `${this.options.restartWindowMs / 60_000} minutes). Use /headroom-restart manually.`,
      );
    }

    // Resolve command if not cached
    if (!this.command) {
      this.command = await resolveHeadroomCommand();
    }

    // Stop existing process if cwd changed
    if (this.child && this.currentCwdKey !== canonicalKey) {
      await this.stopInternal("cwd-changed");
    }

    // Allocate port with retry
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < this.options.maximumPortAttempts; attempt++) {
      try {
        const port = await allocateLoopbackPort();
        await this.spawnAndWait(port, canonical, canonicalKey);
        this.recordAutomaticRestart();
        return; // Success
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        // If port conflict, try again
        if (lastError.message.includes("EADDRINUSE")) {
          continue;
        }
        break;
      }
    }

    this.state = "failed";
    throw lastError ?? new Error("Failed to start Headroom after maximum attempts");
  }

  private async spawnAndWait(
    port: number,
    canonical: string,
    canonicalKey: string,
  ): Promise<void> {
    ensureSessionDir(this.runtimeId);
    const logFile = getLogFile(this.runtimeId);

    const env = buildHeadroomEnvironment({ ...process.env });
    const args = buildHeadroomArgs(port);

    const spawned = spawnHeadroomProcess({
      command: this.command!,
      cwd: canonical,
      port,
      logFile,
      env,
      args,
    });

    this.child = spawned.child;
    this.currentCwd = canonical;
    this.currentCwdKey = canonicalKey;

    // Write metadata immediately after spawn (before health check)
    // so orphan scanner can find and kill this process if startup fails
    const startedAt = new Date().toISOString();
    writeSessionMetadata(this.runtimeId, {
      runtimeId: this.runtimeId,
      piPid: this.ownerPid,
      headroomPid: spawned.pid,
      cwd: canonical,
      port,
      startedAt,
      state: "starting",
    });

    // Set up exit handler
    this.child.on("exit", (code, signal) => {
      if (this.expectedExit) return;
      console.error(
        `[pi-headroom] Headroom exited unexpectedly (code=${code}, signal=${signal}) runtime=${this.runtimeId}`,
      );
      this.state = "failed";
      this.processInfo = null;
      this.child = null;
    });

    this.child.on("error", (error) => {
      if (this.expectedExit) return;
      console.error(
        `[pi-headroom] Headroom error: ${error.message} runtime=${this.runtimeId}`,
      );
      this.state = "failed";
      this.processInfo = null;
      this.child = null;
    });

    // Wait for health — if this fails, kill the child process
    try {
      await waitForHeadroomReady(
        port,
        this.child,
        this.options.startupTimeoutMs,
        this.options.healthPollInitialDelayMs,
        this.options.healthPollMaximumDelayMs,
        logFile,
      );
    } catch (healthError) {
      // Kill the child process that failed to become healthy
      const childPid = spawned.pid;
      this.child = null;
      this.processInfo = null;
      this.currentCwd = null;
      this.currentCwdKey = null;
      this.state = "failed";

      await terminateProcessTreeWindows(
        childPid,
        this.options.gracefulShutdownTimeoutMs,
      ).catch(() => {});

      // Update metadata to reflect failure
      try {
        writeSessionMetadata(this.runtimeId, {
          runtimeId: this.runtimeId,
          piPid: this.ownerPid,
          headroomPid: childPid,
          cwd: canonical,
          port,
          startedAt,
          state: "failed",
          error: healthError instanceof Error ? healthError.message : String(healthError),
        });
      } catch {
        // Best-effort
      }

      throw healthError;
    }

    this.processInfo = {
      pid: spawned.pid,
      port,
      cwd: canonical,
      startedAt,
      logFile,
    };

    this.state = "ready";

    // Update metadata to ready state
    writeSessionMetadata(this.runtimeId, {
      runtimeId: this.runtimeId,
      piPid: this.ownerPid,
      headroomPid: spawned.pid,
      cwd: canonical,
      port,
      startedAt,
      state: "ready",
    });
  }

  private async stopInternal(reason: string): Promise<void> {
    if (this.state === "idle" || this.state === "stopped") {
      return;
    }

    this.state = "stopping";
    this.expectedExit = true;

    const pid = this.child?.pid;

    if (pid) {
      await terminateProcessTreeWindows(
        pid,
        this.options.gracefulShutdownTimeoutMs,
      );
    }

    this.child = null;
    this.processInfo = null;
    this.currentCwd = null;
    this.currentCwdKey = null;
    this.state = "stopped";
    this.expectedExit = false;

    // Write updated metadata
    try {
      writeSessionMetadata(this.runtimeId, {
        runtimeId: this.runtimeId,
        piPid: this.ownerPid,
        state: "stopped",
        stoppedAt: new Date().toISOString(),
        reason,
      });
    } catch {
      // Best-effort metadata update
    }
  }

  /**
   * Check if automatic restart is allowed within the restart window.
   */
  canAutomaticallyRestart(): boolean {
    const now = Date.now();
    this.automaticRestartTimes = this.automaticRestartTimes.filter(
      (time) => now - time < this.options.restartWindowMs,
    );
    return this.automaticRestartTimes.length < this.options.maximumAutomaticRestarts;
  }

  recordAutomaticRestart(): void {
    this.automaticRestartTimes.push(Date.now());
  }

  clearRestartLimiter(): void {
    this.automaticRestartTimes = [];
  }
}

// ── Path utilities (exported for testing) ────────────────────────

export { canonicalizeWorkspacePath, workspaceComparisonKey };

// ── Orphan cleanup ───────────────────────────────────────────────

/**
 * Scan the sessions directory and clean up orphaned Headroom processes.
 * An orphan is a session whose owner Pi process no longer exists.
 */
import { readdirSync, readFileSync } from "node:fs";
import { isProcessAlive } from "./windows-process.js";

export async function cleanupOrphanedSessions(): Promise<void> {
  const sessionsRoot = getStateRoot();
  let entries: string[];
  try {
    entries = readdirSync(sessionsRoot);
  } catch {
    return; // Directory doesn't exist yet
  }

  for (const entry of entries) {
    const sessionFile = join(sessionsRoot, entry, "session.json");
    let metadata: Record<string, unknown>;
    try {
      metadata = JSON.parse(readFileSync(sessionFile, "utf8"));
    } catch {
      continue; // Can't read metadata, skip
    }

    const piPid = metadata.piPid as number | undefined;
    const headroomPid = metadata.headroomPid as number | undefined;

    // If owner Pi process doesn't exist, clean up
    if (piPid && !isProcessAlive(piPid)) {
      console.log(
        `[pi-headroom] cleaning up orphan session ${entry} (piPid=${piPid})`,
      );

      if (headroomPid) {
        await terminateProcessTreeWindows(headroomPid, 2_000).catch(() => {});
      }

      // Remove session directory
      try {
        rmSync(join(sessionsRoot, entry), { recursive: true, force: true });
      } catch {
        // Best-effort cleanup
      }
    }
  }
}
