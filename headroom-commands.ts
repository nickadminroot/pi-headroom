/**
 * Headroom extension commands.
 *
 * /headroom-status — show current Headroom state
 * /headroom-restart — stop and restart Headroom
 * /headroom-stop — stop the current Headroom
 * /headroom-log — show path to Headroom log file
 */

import type { ExtensionAPI, ExtensionCtx } from "./types.js";
import type { HeadroomSessionRuntime } from "./session-runtime.js";

type UiLevel = "info" | "warn" | "error" | "success";

function notifyUi(
  ctx: ExtensionCtx,
  message: string,
  level: UiLevel,
): void {
  try {
    ctx.ui.notify(message, level);
  } catch {
    // ignore stale ctx errors
  }
}

/**
 * Register all Headroom commands.
 */
export function registerCommands(
  pi: ExtensionAPI,
  getRuntime: () => HeadroomSessionRuntime,
  applyProviderRouting: (ctx: ExtensionCtx) => Promise<void>,
): void {
  // ── /headroom-status ──────────────────────────────────────
  pi.registerCommand("headroom-status", {
    description: "Show Headroom process status and configuration.",
    handler: async (_args: string, ctx: ExtensionCtx) => {
      const runtime = getRuntime();
      const state = runtime.getState();
      const info = runtime.getProcessInfo();

      const lines: string[] = [`State: ${state}`];

      if (state === "starting") {
        lines.push(`Elapsed: starting...`);
        lines.push(`CWD: ${ctx.cwd ?? process.cwd()}`);
      } else if (state === "ready" && info) {
        lines.push(`Pi PID: ${runtime.ownerPid}`);
        lines.push(`Headroom PID: ${info.pid}`);
        lines.push(`Port: ${info.port}`);
        lines.push(`CWD: ${info.cwd}`);
        lines.push(`Runtime ID: ${runtime.runtimeId}`);
        lines.push(`Code Graph: enabled`);
        lines.push(`Log: ${info.logFile}`);
      } else if (state === "failed") {
        lines.push(`CWD: ${ctx.cwd ?? process.cwd()}`);
        if (info?.logFile) {
          lines.push(`Log: ${info.logFile}`);
        }
        lines.push(`Try /headroom-restart to retry.`);
      } else {
        lines.push(`CWD: ${ctx.cwd ?? process.cwd()}`);
      }

      notifyUi(ctx, lines.join("\n"), state === "failed" ? "error" : "info");
    },
  });

  // ── /headroom-restart ─────────────────────────────────────
  pi.registerCommand("headroom-restart", {
    description: "Stop and restart Headroom for the current workspace.",
    handler: async (_args: string, ctx: ExtensionCtx) => {
      const runtime = getRuntime();
      const cwd = ctx.cwd ?? process.cwd();

      notifyUi(ctx, "Restarting Headroom...", "info");

      await runtime.restart(cwd, "manual-restart");
      await applyProviderRouting(ctx);

      const info = runtime.getProcessInfo();
      if (info) {
        notifyUi(
          ctx,
          `Headroom ready. Port: ${info.port}, PID: ${info.pid}`,
          "success",
        );
      } else {
        notifyUi(ctx, "Headroom restart failed.", "error");
      }
    },
  });

  // ── /headroom-stop ────────────────────────────────────────
  pi.registerCommand("headroom-stop", {
    description: "Stop the current Headroom process.",
    handler: async (_args: string, ctx: ExtensionCtx) => {
      const runtime = getRuntime();

      if (runtime.getState() === "idle" || runtime.getState() === "stopped") {
        notifyUi(ctx, "Headroom is not running.", "info");
        return;
      }

      await runtime.stop("manual-stop");
      notifyUi(ctx, "Headroom stopped. It will restart on the next request.", "info");
    },
  });

  // ── /headroom-log ─────────────────────────────────────────
  pi.registerCommand("headroom-log", {
    description: "Show the path to the Headroom log file.",
    handler: async (_args: string, ctx: ExtensionCtx) => {
      const runtime = getRuntime();
      const info = runtime.getProcessInfo();

      if (info?.logFile) {
        notifyUi(ctx, `Log file: ${info.logFile}`, "info");
      } else {
        notifyUi(ctx, "No log file available. Headroom is not running.", "info");
      }
    },
  });
}
