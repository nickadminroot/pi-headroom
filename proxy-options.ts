/**
 * Headroom CLI options and environment configuration.
 *
 * Builds the command-line arguments and environment variables
 * for spawning a Headroom process.
 *
 * The environment supports both openai-codex and opencode-go
 * simultaneously, since Headroom can handle both backends.
 */

import { createHash } from "node:crypto";

/**
 * Build the Headroom CLI arguments.
 *
 * Args:
 *   proxy --host 127.0.0.1 --port <port>
 *   --mode token
 *   --code-aware
 *   --code-graph
 *   --memory --memory-storage project
 *   --no-ccr-inject-tool (if supported)
 */
export function buildHeadroomArgs(port: number): string[] {
  return [
    "proxy",
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--mode",
    "token",
    "--code-aware",
    "--code-graph",
    "--memory",
    "--memory-storage",
    "project",
  ];
}

/**
 * Build the Headroom environment.
 *
 * Configures environment for both openai-codex and opencode-go:
 * - OPENAI_TARGET_API_URL: OpenCode Go upstream
 * - ANTHROPIC_TARGET_API_URL: OpenCode Go upstream
 * - HEADROOM_BACKEND: "anthropic" (for opencode-go)
 *
 * The actual API keys are inherited from the parent Pi process environment.
 *
 * Note: openai-codex uses its own OAuth flow through Pi, so we don't
 * need to set specific env vars for it. The HEADROOM_BACKEND="openai"
 * for codex is set by Headroom itself when it detects codex traffic.
 */
export function buildHeadroomEnvironment(
  baseEnv: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  const env = { ...baseEnv };

  // OpenCode Go upstream (used for both OPENAI and ANTHROPIC targets)
  const opencodeUpstream =
    process.env.PI_HEADROOM_OPENCODE_GO_UPSTREAM?.trim() ??
    "https://opencode.ai/zen/go";

  env.OPENAI_TARGET_API_URL = opencodeUpstream;
  env.ANTHROPIC_TARGET_API_URL = opencodeUpstream;
  env.HEADROOM_BACKEND = "anthropic";

  return env;
}

/**
 * Generate a runtime ID from process PID, timestamp, and random UUID.
 *
 * Uses SHA-256 truncated to 24 characters.
 */
export function createRuntimeId(): string {
  const hash = createHash("sha256");
  hash.update(`${process.pid}:${Date.now()}:${crypto.randomUUID()}`);
  return hash.digest("hex").slice(0, 24);
}
