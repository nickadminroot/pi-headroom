import { describe, it, expect, beforeEach } from "vitest";
import { HeadroomSessionRuntime } from "../session-runtime.js";
import { removeSessionRuntime, getOrCreateSessionRuntime } from "../runtime-state.js";

describe("HeadroomSessionRuntime", () => {
  let runtime: HeadroomSessionRuntime;

  beforeEach(() => {
    runtime = new HeadroomSessionRuntime({
      startupTimeoutMs: 5_000,
      healthPollInitialDelayMs: 100,
      healthPollMaximumDelayMs: 200,
      gracefulShutdownTimeoutMs: 500,
    });
  });

  it("starts in idle state", () => {
    expect(runtime.getState()).toBe("idle");
  });

  it("has a unique runtime ID", () => {
    expect(runtime.runtimeId).toBeTruthy();
    expect(runtime.runtimeId.length).toBe(24);
  });

  it("has correct owner PID", () => {
    expect(runtime.ownerPid).toBe(process.pid);
  });

  it("no process info when idle", () => {
    expect(runtime.getProcessInfo()).toBeNull();
    expect(runtime.getPort()).toBeNull();
    expect(runtime.getCwd()).toBeNull();
  });

  it("can check restart eligibility", () => {
    // Initially should be able to restart
    expect(runtime.canAutomaticallyRestart()).toBe(true);
  });

  it("can clear restart limiter", () => {
    runtime.recordAutomaticRestart();
    runtime.recordAutomaticRestart();
    runtime.recordAutomaticRestart();
    // After 3, should be at limit
    expect(runtime.canAutomaticallyRestart()).toBe(false);

    // After clearing, should be able to restart again
    runtime.clearRestartLimiter();
    expect(runtime.canAutomaticallyRestart()).toBe(true);
  });
});

describe("getOrCreateSessionRuntime", () => {
  let runtime: HeadroomSessionRuntime;

  beforeEach(() => {
    runtime = new HeadroomSessionRuntime();
    removeSessionRuntime(runtime);
  });

  it("creates new runtime on first call", () => {
    const r = getOrCreateSessionRuntime(() => new HeadroomSessionRuntime());
    expect(r).toBeTruthy();
    expect(r.ownerPid).toBe(process.pid);
    removeSessionRuntime(r);
  });

  it("returns same runtime on subsequent calls", () => {
    const r1 = getOrCreateSessionRuntime(() => new HeadroomSessionRuntime());
    const r2 = getOrCreateSessionRuntime(() => new HeadroomSessionRuntime());
    expect(r1).toBe(r2);
    removeSessionRuntime(r1);
  });
});
