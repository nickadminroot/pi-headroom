/**
 * pi-headroom — One Headroom process per Pi process.
 *
 * Architecture:
 *   Pi process → Headroom child process
 *     ├── Code Graph (cwd-specific)
 *     ├── openai-codex support
 *     └── opencode-go support
 *
 * Each Pi gets exactly one Headroom, started eagerly on session_start.
 * The first request waits for health readiness before sending.
 */

import type { ExtensionAPI, ExtensionCtx, ManagedProvider, ProviderModel } from "./types.js";
import {
  HeadroomSessionRuntime,
  canonicalizeWorkspacePath,
  workspaceComparisonKey,
  cleanupOrphanedSessions,
} from "./session-runtime.js";
import { getOrCreateSessionRuntime } from "./runtime-state.js";
import { managedProviderFor, providerIds, registerProvider, routedBaseUrlForModel } from "./provider-registry.js";
import { buildHeadroomHeaders, resolveUserId } from "./request-identity.js";
import { registerHeadroomRetrieveTool } from "./headroom-retrieve.js";
import { registerCommands } from "./headroom-commands.js";

const STATUS_SLOT = "pi-headroom";

// ── Identity state ───────────────────────────────────────────────

let currentSessionId = "";

function updateSessionId(ctx: ExtensionCtx): void {
  // Use cwd-based session ID since we don't have direct access to Pi session metadata
  const cwd = ctx.cwd ?? process.cwd();
  currentSessionId = `pi-${process.pid}-${workspaceComparisonKey(canonicalizeWorkspacePath(cwd))}`;
}

// ── Provider routing ─────────────────────────────────────────────

async function applyCurrentProviderRouting(
  pi: ExtensionAPI,
  ctx: ExtensionCtx,
  runtime: HeadroomSessionRuntime,
): Promise<void> {
  const model = ctx.model;
  const provider = managedProviderFor(model);

  if (!provider) return;

  await runtime.ensureReady(ctx.cwd ?? process.cwd());

  const port = runtime.getPort();
  if (!port) return;

  const rootUrl = `http://127.0.0.1:${port}`;
  const baseUrl = routedBaseUrlForModel(provider, rootUrl, model);
  const userId = resolveUserId();

  const headers = buildHeadroomHeaders({
    cwd: runtime.getCwd() ?? ctx.cwd ?? process.cwd(),
    userId,
    sessionId: currentSessionId,
  });

  registerProvider(pi, provider, rootUrl, headers);
}

// ── UI helpers ───────────────────────────────────────────────────

function updateUiStatus(ctx: ExtensionCtx, runtime: HeadroomSessionRuntime): void {
  try {
    const state = runtime.getState();
    const info = runtime.getProcessInfo();

    if (state === "ready" && info) {
      ctx.ui.setStatus?.(STATUS_SLOT, `Headroom ready @ :${info.port}`);
    } else if (state === "starting") {
      ctx.ui.setStatus?.(STATUS_SLOT, "Headroom starting...");
    } else if (state === "failed") {
      ctx.ui.setStatus?.(STATUS_SLOT, "Headroom failed");
    } else {
      ctx.ui.setStatus?.(STATUS_SLOT, "Headroom idle");
    }
  } catch {
    // Ignore stale ctx errors
  }
}

// ── Extension entry point ────────────────────────────────────────

export default async function headroomExtension(
  pi: ExtensionAPI,
): Promise<void> {
  // Clean up orphaned sessions from previous crashes
  await cleanupOrphanedSessions().catch(() => {});

  // Get or create the singleton runtime for this Pi process
  const runtime = getOrCreateSessionRuntime(
    () => new HeadroomSessionRuntime(),
  );

  // Register commands
  registerCommands(pi, () => runtime, async (ctx) => {
    await applyCurrentProviderRouting(pi, ctx, runtime);
  });

  // Register CCR retrieval tool
  registerHeadroomRetrieveTool(pi, () => runtime);

  // ── Lifecycle events ─────────────────────────────────────

  // session_start: eager warmup (non-blocking)
  pi.on("session_start", async (_event: unknown, ctx: ExtensionCtx) => {
    updateSessionId(ctx);
    const cwd = ctx.cwd ?? process.cwd();

    // Non-blocking warmup
    void runtime.warmup(cwd).catch((error) => {
      runtime.recordWarmupError(error);
    });

    updateUiStatus(ctx, runtime);
  });

  // before_agent_start: readiness barrier + provider routing
  pi.on("before_agent_start", async (_event: unknown, ctx: ExtensionCtx) => {
    const cwd = ctx.cwd ?? process.cwd();

    // Wait for Headroom readiness
    await runtime.ensureReady(cwd);

    // Apply provider routing
    await applyCurrentProviderRouting(pi, ctx, runtime);

    updateUiStatus(ctx, runtime);
  });

  // model_select: update routing without restart
  pi.on("model_select", async (event: unknown, ctx: ExtensionCtx) => {
    const modelEvent = event as { model?: ProviderModel };
    // If runtime is already ready, apply routing for new model
    if (runtime.getState() === "ready") {
      await applyCurrentProviderRouting(pi, ctx, runtime);
    }
    updateUiStatus(ctx, runtime);
  });

  // session_shutdown: stop Headroom
  pi.on("session_shutdown", async (_event: unknown, _ctx: ExtensionCtx) => {
    await runtime.stop("pi-session-shutdown");
  });
}
