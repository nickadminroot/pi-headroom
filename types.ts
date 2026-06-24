/**
 * Core types for pi-headroom per-Pi session runtime.
 */

// ── Runtime state ────────────────────────────────────────────────

export type HeadroomRuntimeState =
  | "idle"
  | "starting"
  | "ready"
  | "stopping"
  | "stopped"
  | "failed";

// ── Process info ─────────────────────────────────────────────────

export interface HeadroomProcessInfo {
  pid: number;
  port: number;
  cwd: string;
  startedAt: string;
  logFile: string;
}

// ── Runtime options ──────────────────────────────────────────────

export interface HeadroomRuntimeOptions {
  startupTimeoutMs: number;
  healthPollInitialDelayMs: number;
  healthPollMaximumDelayMs: number;
  gracefulShutdownTimeoutMs: number;
  maximumPortAttempts: number;
  maximumAutomaticRestarts: number;
  restartWindowMs: number;
  failOpen: boolean;
}

export const DEFAULT_RUNTIME_OPTIONS: HeadroomRuntimeOptions = {
  startupTimeoutMs: 60_000,
  healthPollInitialDelayMs: 250,
  healthPollMaximumDelayMs: 1_000,
  gracefulShutdownTimeoutMs: 3_000,
  maximumPortAttempts: 3,
  maximumAutomaticRestarts: 3,
  restartWindowMs: 10 * 60_000,
  failOpen: false,
};

// ── Provider model ───────────────────────────────────────────────

export interface ProviderModel {
  id?: string;
  provider: string;
  baseUrl?: string;
  api?: string;
  [key: string]: unknown;
}

// ── Request identity ─────────────────────────────────────────────

export interface PiRequestIdentity {
  cwd: string;
  userId: string;
  sessionId: string;
}

// ── Spawn options ────────────────────────────────────────────────

export interface SpawnHeadroomOptions {
  command: string;
  cwd: string;
  port: number;
  logFile: string;
  env: NodeJS.ProcessEnv;
  args: string[];
}

export interface SpawnedHeadroomProcess {
  pid: number;
  child: import("node:child_process").ChildProcess;
  port: number;
}

// ── Provider types ───────────────────────────────────────────────

export type ManagedProvider =
  | "openai-codex"
  | "opencode-go"
  | "xai"
  | "github-copilot"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "deepseek"
  | "groq"
  | "together"
  | "mistral"
  | "fireworks"
  | "google"
  | "google-vertex"
  | "cerebras"
  | "nvidia"
  | "huggingface"
  | "ant-ling"
  | "moonshotai"
  | "moonshotai-cn"
  | "minimax"
  | "minimax-cn"
  | "xiaomi"
  | "xiaomi-token-plan-cn"
  | "xiaomi-token-plan-ams"
  | "xiaomi-token-plan-sgp"
  | "kimi-coding";

// ── Extension context (minimal interface) ────────────────────────

export type UiLevel = "info" | "warn" | "error" | "success";

export interface ExtensionUI {
  notify(message: string, level?: UiLevel): void;
  setStatus?: (id: string, text: string) => void;
}

export interface ExtensionCtx {
  model?: ProviderModel;
  cwd?: string;
  ui: ExtensionUI;
}

// ── Extension API (minimal interface) ────────────────────────────

export interface ExtensionAPI {
  registerProvider(
    provider: string,
    config: {
      baseUrl?: string;
      headers?: Record<string, string>;
      oauth?: Record<string, unknown>;
    },
  ): void;
  unregisterProvider(provider: string): void;
  registerTool(
    name: string,
    config: {
      description: string;
      parameters: Record<string, unknown>;
      execute: (args: Record<string, unknown>, ctx: unknown) => Promise<string>;
    },
  ): void;
  registerCommand(
    name: string,
    config: {
      description: string;
      handler: (args: string, ctx: ExtensionCtx) => Promise<void>;
    },
  ): void;
  on(event: string, handler: (event: unknown, ctx: ExtensionCtx) => Promise<void>): void;
}
