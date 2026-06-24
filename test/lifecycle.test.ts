import { describe, it, expect, beforeEach } from "vitest";
import { HeadroomSessionRuntime } from "../session-runtime.js";
import { isProcessAlive } from "../windows-process.js";

describe("lifecycle", () => {
  describe("state transitions", () => {
    it("starts in idle state", () => {
      const runtime = new HeadroomSessionRuntime();
      expect(runtime.getState()).toBe("idle");
    });

    it("stop on idle does nothing", async () => {
      const runtime = new HeadroomSessionRuntime();
      await runtime.stop("test");
      expect(runtime.getState()).toBe("idle");
    });
  });

  describe("process utilities", () => {
    it("isProcessAlive returns false for PID 0", () => {
      expect(isProcessAlive(0)).toBe(false);
    });

    it("isProcessAlive returns false for negative PID", () => {
      expect(isProcessAlive(-1)).toBe(false);
    });

    it("isProcessAlive returns true for current process", () => {
      expect(isProcessAlive(process.pid)).toBe(true);
    });

    it("isProcessAlive returns false for non-existent PID", () => {
      // Use a very high PID that's unlikely to exist
      expect(isProcessAlive(999999999)).toBe(false);
    });
  });

  describe("restart limiter", () => {
    it("allows restarts within window", () => {
      const runtime = new HeadroomSessionRuntime({
        maximumAutomaticRestarts: 3,
        restartWindowMs: 60_000,
      });

      expect(runtime.canAutomaticallyRestart()).toBe(true);
      runtime.recordAutomaticRestart();
      expect(runtime.canAutomaticallyRestart()).toBe(true);
      runtime.recordAutomaticRestart();
      expect(runtime.canAutomaticallyRestart()).toBe(true);
      runtime.recordAutomaticRestart();
      expect(runtime.canAutomaticallyRestart()).toBe(false);
    });

    it("clears restart limiter", () => {
      const runtime = new HeadroomSessionRuntime({
        maximumAutomaticRestarts: 2,
        restartWindowMs: 60_000,
      });

      runtime.recordAutomaticRestart();
      runtime.recordAutomaticRestart();
      expect(runtime.canAutomaticallyRestart()).toBe(false);

      runtime.clearRestartLimiter();
      expect(runtime.canAutomaticallyRestart()).toBe(true);
    });
  });
});
