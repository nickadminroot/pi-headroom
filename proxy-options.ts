/**
 * Headroom CLI options and environment configuration.
 *
 * Builds the command-line arguments and environment variables
 * for spawning a Headroom process.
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
 * Sets upstream URLs for OpenCode Go support.
 * The actual API keys are inherited from the parent Pi process environment.
 */
export function buildHeadroomEnvironment(
  baseEnv: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  const env = { ...baseEnv };

  // OpenCode Go upstream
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
