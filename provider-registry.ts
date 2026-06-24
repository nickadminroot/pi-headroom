/**
 * Provider registry for pi-headroom.
 *
 * Manages provider-specific routing through the local Headroom proxy.
 * Supports openai-codex, opencode-go, and all existing providers.
 */

import type { ExtensionAPI, ManagedProvider, ProviderModel } from "./types.js";

// ── Provider families ────────────────────────────────────────────

type ProviderFamily = "openai" | "anthropic" | "gemini" | "codex" | "opencode" | "custom";
type RoutedBaseStyle = "openai" | "root" | "google-v1beta" | "codex" | "opencode";

// ── Provider spec ────────────────────────────────────────────────

interface ManagedProviderSpec {
  provider: ManagedProvider;
  displayName: string;
  family: ProviderFamily;
  preferredPortEnv: string;
  defaultPreferredPort: number;
  buildProxyEnv(): Record<string, string>;
  buildRoutedBaseUrl(rootUrl: string, model?: ProviderModel): string;
  register(pi: ExtensionAPI, rootUrl: string, headers: Record<string, string>): void;
}

// ── Helper functions ─────────────────────────────────────────────

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw?.trim()) return fallback;
  const value = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function openaiStyleBaseUrl(rootUrl: string): string {
  return `${rootUrl}/v1`;
}

function rootBaseUrl(rootUrl: string): string {
  return rootUrl;
}

function googleV1betaBaseUrl(rootUrl: string): string {
  return `${rootUrl}/v1beta`;
}

// ── Provider specs ───────────────────────────────────────────────

const OPENAI_FAMILY_ENV: Record<string, string> = {
  HEADROOM_BACKEND: "openai",
  LITELLM_SUPPRESS_DEBUG_INFO: "True",
};

const PROVIDER_SPECS: Record<ManagedProvider, ManagedProviderSpec> = {
  // ── OpenAI Codex ────────────────────────────────────────────
  "openai-codex": {
    provider: "openai-codex",
    displayName: "OpenAI Codex",
    family: "codex",
    preferredPortEnv: "PI_HEADROOM_CODEX_PORT",
    defaultPreferredPort: 8820,
    buildProxyEnv() {
      return {
        HEADROOM_BACKEND: "openai",
        LITELLM_SUPPRESS_DEBUG_INFO: "True",
      };
    },
    buildRoutedBaseUrl(rootUrl: string) {
      return `${rootUrl}/backend-api`;
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("openai-codex", {
        baseUrl: `${rootUrl}/backend-api`,
        headers,
      });
    },
  },

  // ── OpenCode Go ─────────────────────────────────────────────
  "opencode-go": {
    provider: "opencode-go",
    displayName: "OpenCode Go",
    family: "opencode",
    preferredPortEnv: "PI_HEADROOM_OPENCODE_PORT",
    defaultPreferredPort: 8821,
    buildProxyEnv() {
      return {
        HEADROOM_BACKEND: "anthropic",
        LITELLM_SUPPRESS_DEBUG_INFO: "True",
      };
    },
    buildRoutedBaseUrl(rootUrl: string, model?: ProviderModel) {
      if (model?.api === "anthropic-messages") {
        return rootUrl;
      }
      if (model?.api === "openai-completions") {
        return `${rootUrl}/v1`;
      }
      return rootUrl;
    },
    register(pi, rootUrl, headers) {
      // Base registration with root URL; actual routing done dynamically
      pi.registerProvider("opencode-go", {
        baseUrl: rootUrl,
        headers,
      });
    },
  },

  // ── Existing providers ──────────────────────────────────────
  xai: {
    provider: "xai",
    displayName: "xAI",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_XAI_PORT",
    defaultPreferredPort: 8787,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_XAI_UPSTREAM?.trim() || "https://api.x.ai",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("xai", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  "github-copilot": {
    provider: "github-copilot",
    displayName: "GitHub Copilot",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_COPILOT_PORT",
    defaultPreferredPort: 8788,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_COPILOT_UPSTREAM?.trim() || "https://api.githubcopilot.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("github-copilot", {
        baseUrl: openaiStyleBaseUrl(rootUrl),
        headers,
      });
    },
  },

  openai: {
    provider: "openai",
    displayName: "OpenAI",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_OPENAI_PORT",
    defaultPreferredPort: 8789,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_OPENAI_UPSTREAM?.trim() || "https://api.openai.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("openai", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  anthropic: {
    provider: "anthropic",
    displayName: "Anthropic",
    family: "anthropic",
    preferredPortEnv: "PI_HEADROOM_ANTHROPIC_PORT",
    defaultPreferredPort: 8790,
    buildProxyEnv() {
      return {
        ANTHROPIC_TARGET_API_URL: process.env.PI_HEADROOM_ANTHROPIC_UPSTREAM?.trim() || "https://api.anthropic.com",
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return rootBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("anthropic", { baseUrl: rootBaseUrl(rootUrl), headers });
    },
  },

  openrouter: {
    provider: "openrouter",
    displayName: "OpenRouter",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_OPENROUTER_PORT",
    defaultPreferredPort: 8791,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_OPENROUTER_UPSTREAM?.trim() || "https://openrouter.ai/api",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("openrouter", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  deepseek: {
    provider: "deepseek",
    displayName: "DeepSeek",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_DEEPSEEK_PORT",
    defaultPreferredPort: 8792,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_DEEPSEEK_UPSTREAM?.trim() || "https://api.deepseek.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("deepseek", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  groq: {
    provider: "groq",
    displayName: "Groq",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_GROQ_PORT",
    defaultPreferredPort: 8793,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_GROQ_UPSTREAM?.trim() || "https://api.groq.com/openai",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("groq", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  together: {
    provider: "together",
    displayName: "Together",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_TOGETHER_PORT",
    defaultPreferredPort: 8794,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_TOGETHER_UPSTREAM?.trim() || "https://api.together.ai",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("together", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  mistral: {
    provider: "mistral",
    displayName: "Mistral",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_MISTRAL_PORT",
    defaultPreferredPort: 8795,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_MISTRAL_UPSTREAM?.trim() || "https://api.mistral.ai",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return rootBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("mistral", { baseUrl: rootBaseUrl(rootUrl), headers });
    },
  },

  fireworks: {
    provider: "fireworks",
    displayName: "Fireworks",
    family: "anthropic",
    preferredPortEnv: "PI_HEADROOM_FIREWORKS_PORT",
    defaultPreferredPort: 8796,
    buildProxyEnv() {
      return {
        ANTHROPIC_TARGET_API_URL: process.env.PI_HEADROOM_FIREWORKS_UPSTREAM?.trim() || "https://api.fireworks.ai/inference",
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return rootBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("fireworks", { baseUrl: rootBaseUrl(rootUrl), headers });
    },
  },

  google: {
    provider: "google",
    displayName: "Google Gemini",
    family: "gemini",
    preferredPortEnv: "PI_HEADROOM_GEMINI_PORT",
    defaultPreferredPort: 8797,
    buildProxyEnv() {
      return {
        GEMINI_TARGET_API_URL: process.env.PI_HEADROOM_GEMINI_UPSTREAM?.trim() || "https://generativelanguage.googleapis.com",
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return googleV1betaBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("google", { baseUrl: googleV1betaBaseUrl(rootUrl), headers });
    },
  },

  "google-vertex": {
    provider: "google-vertex",
    displayName: "Google Vertex",
    family: "gemini",
    preferredPortEnv: "PI_HEADROOM_VERTEX_PORT",
    defaultPreferredPort: 8798,
    buildProxyEnv() {
      return {
        VERTEX_TARGET_API_URL: process.env.PI_HEADROOM_VERTEX_UPSTREAM?.trim() || "https://us-central1-aiplatform.googleapis.com",
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return rootBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("google-vertex", { baseUrl: rootBaseUrl(rootUrl), headers });
    },
  },

  cerebras: {
    provider: "cerebras",
    displayName: "Cerebras",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_CEREBRAS_PORT",
    defaultPreferredPort: 8799,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_CEREBRAS_UPSTREAM?.trim() || "https://api.cerebras.ai",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("cerebras", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  nvidia: {
    provider: "nvidia",
    displayName: "NVIDIA NIM",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_NVIDIA_PORT",
    defaultPreferredPort: 8800,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_NVIDIA_UPSTREAM?.trim() || "https://integrate.api.nvidia.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("nvidia", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  huggingface: {
    provider: "huggingface",
    displayName: "Hugging Face",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_HUGGINGFACE_PORT",
    defaultPreferredPort: 8801,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_HUGGINGFACE_UPSTREAM?.trim() || "https://router.huggingface.co",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("huggingface", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  "ant-ling": {
    provider: "ant-ling",
    displayName: "Ant Ling",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_ANT_LING_PORT",
    defaultPreferredPort: 8802,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_ANT_LING_UPSTREAM?.trim() || "https://api.ant-ling.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("ant-ling", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  moonshotai: {
    provider: "moonshotai",
    displayName: "Moonshot AI",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_MOONSHOTAI_PORT",
    defaultPreferredPort: 8803,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_MOONSHOTAI_UPSTREAM?.trim() || "https://api.moonshot.ai",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("moonshotai", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  "moonshotai-cn": {
    provider: "moonshotai-cn",
    displayName: "Moonshot AI CN",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_MOONSHOTAI_CN_PORT",
    defaultPreferredPort: 8804,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_MOONSHOTAI_CN_UPSTREAM?.trim() || "https://api.moonshot.cn",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("moonshotai-cn", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  minimax: {
    provider: "minimax",
    displayName: "MiniMax",
    family: "anthropic",
    preferredPortEnv: "PI_HEADROOM_MINIMAX_PORT",
    defaultPreferredPort: 8805,
    buildProxyEnv() {
      return {
        ANTHROPIC_TARGET_API_URL: process.env.PI_HEADROOM_MINIMAX_UPSTREAM?.trim() || "https://api.minimax.io/anthropic",
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return rootBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("minimax", { baseUrl: rootBaseUrl(rootUrl), headers });
    },
  },

  "minimax-cn": {
    provider: "minimax-cn",
    displayName: "MiniMax CN",
    family: "anthropic",
    preferredPortEnv: "PI_HEADROOM_MINIMAX_CN_PORT",
    defaultPreferredPort: 8806,
    buildProxyEnv() {
      return {
        ANTHROPIC_TARGET_API_URL: process.env.PI_HEADROOM_MINIMAX_CN_UPSTREAM?.trim() || "https://api.minimaxi.com/anthropic",
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return rootBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("minimax-cn", { baseUrl: rootBaseUrl(rootUrl), headers });
    },
  },

  xiaomi: {
    provider: "xiaomi",
    displayName: "Xiaomi MiMo",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_XIAOMI_PORT",
    defaultPreferredPort: 8807,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_XIAOMI_UPSTREAM?.trim() || "https://api.xiaomimimo.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("xiaomi", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  "xiaomi-token-plan-cn": {
    provider: "xiaomi-token-plan-cn",
    displayName: "Xiaomi Token Plan CN",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_XIAOMI_TOKEN_CN_PORT",
    defaultPreferredPort: 8808,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_XIAOMI_TOKEN_CN_UPSTREAM?.trim() || "https://token-plan-cn.xiaomimimo.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("xiaomi-token-plan-cn", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  "xiaomi-token-plan-ams": {
    provider: "xiaomi-token-plan-ams",
    displayName: "Xiaomi Token Plan AMS",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_XIAOMI_TOKEN_AMS_PORT",
    defaultPreferredPort: 8809,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_XIAOMI_TOKEN_AMS_UPSTREAM?.trim() || "https://token-plan-ams.xiaomimimo.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("xiaomi-token-plan-ams", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  "xiaomi-token-plan-sgp": {
    provider: "xiaomi-token-plan-sgp",
    displayName: "Xiaomi Token Plan SGP",
    family: "openai",
    preferredPortEnv: "PI_HEADROOM_XIAOMI_TOKEN_SGP_PORT",
    defaultPreferredPort: 8810,
    buildProxyEnv() {
      return {
        OPENAI_TARGET_API_URL: process.env.PI_HEADROOM_XIAOMI_TOKEN_SGP_UPSTREAM?.trim() || "https://token-plan-sgp.xiaomimimo.com",
        ...OPENAI_FAMILY_ENV,
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return openaiStyleBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("xiaomi-token-plan-sgp", { baseUrl: openaiStyleBaseUrl(rootUrl), headers });
    },
  },

  "kimi-coding": {
    provider: "kimi-coding",
    displayName: "Kimi Coding",
    family: "anthropic",
    preferredPortEnv: "PI_HEADROOM_KIMI_CODING_PORT",
    defaultPreferredPort: 8811,
    buildProxyEnv() {
      return {
        ANTHROPIC_TARGET_API_URL: process.env.PI_HEADROOM_KIMI_CODING_UPSTREAM?.trim() || "https://api.kimi.com/coding",
      };
    },
    buildRoutedBaseUrl(rootUrl) {
      return rootBaseUrl(rootUrl);
    },
    register(pi, rootUrl, headers) {
      pi.registerProvider("kimi-coding", { baseUrl: rootBaseUrl(rootUrl), headers });
    },
  },
};

// ── Public API ───────────────────────────────────────────────────

const MANAGED_PROVIDERS: ManagedProvider[] = Object.keys(PROVIDER_SPECS) as ManagedProvider[];
const MANAGED_PROVIDER_SET = new Set<string>(MANAGED_PROVIDERS);

/**
 * All managed provider IDs.
 */
export function providerIds(): ManagedProvider[] {
  return [...MANAGED_PROVIDERS];
}

/**
 * Check if a provider string is a managed provider.
 */
export function isManagedProvider(provider: string): provider is ManagedProvider {
  return MANAGED_PROVIDER_SET.has(provider);
}

/**
 * Get the managed provider for a model, if any.
 */
export function managedProviderFor(
  model: { provider: string } | undefined,
): ManagedProvider | undefined {
  if (!model) return undefined;
  return isManagedProvider(model.provider) ? (model.provider as ManagedProvider) : undefined;
}

/**
 * Get the preferred port for a provider.
 */
export function preferredPortFor(provider: ManagedProvider): number {
  const spec = PROVIDER_SPECS[provider];
  return parsePositiveInt(
    process.env[spec.preferredPortEnv],
    spec.defaultPreferredPort,
  );
}

/**
 * Build the provider-specific base URL for routing.
 */
export function routedBaseUrlForModel(
  provider: ManagedProvider,
  proxyRootUrl: string,
  model?: ProviderModel,
): string {
  const spec = PROVIDER_SPECS[provider];
  if (!spec) {
    throw new Error(`Unknown provider: ${provider}`);
  }
  return spec.buildRoutedBaseUrl(proxyRootUrl, model);
}

/**
 * Build the provider environment.
 */
export function buildProviderEnvironment(provider: ManagedProvider): Record<string, string> {
  return PROVIDER_SPECS[provider].buildProxyEnv();
}

/**
 * Register a provider with Pi.
 */
export function registerProvider(
  pi: ExtensionAPI,
  provider: ManagedProvider,
  rootUrl: string,
  headers: Record<string, string>,
): void {
  const spec = PROVIDER_SPECS[provider];
  if (spec) {
    spec.register(pi, rootUrl, headers);
  }
}

/**
 * Get all managed providers that the current model uses.
 * For openai-codex: returns ["openai-codex"]
 * For opencode-go: returns ["opencode-go"]
 * For other providers: returns the matched provider
 */
export function getActiveProviders(model: { provider: string } | undefined): ManagedProvider[] {
  const managed = managedProviderFor(model);
  if (!managed) return [];
  return [managed];
}
