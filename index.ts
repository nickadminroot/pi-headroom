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
 *
 * In this mode, only openai-codex and opencode-go are managed.
 * Other providers (openai, anthropic, etc.) are not routed through Headroom.
 */

import type { ExtensionAPI, ExtensionCtx, ProviderModel } from "./types.js";
import {
  HeadroomSessionRuntime,
  canonicalizeWorkspacePath,
  workspaceComparisonKey,
  cleanupOrphanedSessions,
} from "./session-runtime.js";
import { getOrCreateSessionRuntime } from "./runtime-state.js";
import {
  managedProviderFor,
  providerIds,
  registerProviderWithBaseUrl,
  routedBaseUrlForModel,
  isManagedModel,
} from "./provider-registry.js";
import { buildHeadroomHeaders, resolveUserId } from "./request-identity.js";
import { registerHeadroomRetrieveTool } from "./headroom-retrieve.js";
import { registerCommands } from "./headroom-commands.js";

const STATUS_SLOT = "pi-headroom";

// ── Identity state ───────────────────────────────────────────────

let currentSessionId = "";

/**
 * Build a session-scoped ID.
 *
 * Uses runtime ID + a monotonic counter so that session switches
 * within the same Pi process get distinct IDs.
 */
let sessionCounter = 0;

function updateSessionId(ctx: ExtensionCtx): void {
  const cwd = ctx.cwd ?? process.cwd();
  const canonical = canonicalizeWorkspacePath(cwd);
  const cwdKey = workspaceComparisonKey(canonical);
  sessionCounter++;
  currentSessionId = `pi-${process.pid}-${sessionCounter}-${cwdKey}`;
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

  // Compute the provider-specific base URL (with /backend-api or /v1)
  const baseUrl = routedBaseUrlForModel(provider, rootUrl, model);

  const userId = resolveUserId();

  const headers = buildHeadroomHeaders({
    cwd: runtime.getCwd() ?? ctx.cwd ?? process.cwd(),
    userId,
    sessionId: currentSessionId,
  });

  // Register with the correctly computed baseUrl
  registerProviderWithBaseUrl(pi, provider, baseUrl, headers);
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

    // Apply provider routing with the model from ctx
    await applyCurrentProviderRouting(pi, ctx, runtime);

    updateUiStatus(ctx, runtime);
  });

  // model_select: update routing for the new model
  pi.on("model_select", async (event: unknown, ctx: ExtensionCtx) => {
    const modelEvent = event as { model?: ProviderModel };

    // If runtime is already ready, apply routing for the new model
    // Use the model from the event, not from ctx (which may be stale)
    if (runtime.getState() === "ready") {
      const model = modelEvent.model ?? ctx.model;
      const provider = managedProviderFor(model);

      if (provider) {
        const port = runtime.getPort();
        if (port) {
          const rootUrl = `http://127.0.0.1:${port}`;
          const baseUrl = routedBaseUrlForModel(provider, rootUrl, model);
          const userId = resolveUserId();
          const headers = buildHeadroomHeaders({
            cwd: runtime.getCwd() ?? ctx.cwd ?? process.cwd(),
            userId,
            sessionId: currentSessionId,
          });
          registerProviderWithBaseUrl(pi, provider, baseUrl, headers);
        }
      }
    }

    updateUiStatus(ctx, runtime);
  });

  // session_shutdown: stop Headroom
  pi.on("session_shutdown", async (_event: unknown, _ctx: ExtensionCtx) => {
    await runtime.stop("pi-session-shutdown");
  });
}
