/**
 * Provider registry for pi-headroom.
 *
 * Manages provider-specific routing through the local Headroom proxy.
 * In this per-Pi mode, only openai-codex and opencode-go are managed.
 */

import type { ExtensionAPI, ProviderModel } from "./types.js";

// ── Managed providers in this mode ───────────────────────────────

type ManagedProvider = "openai-codex" | "opencode-go";

const MANAGED_PROVIDERS: ManagedProvider[] = ["openai-codex", "opencode-go"];
const MANAGED_PROVIDER_SET = new Set<string>(MANAGED_PROVIDERS);

// ── Provider spec ────────────────────────────────────────────────

interface ManagedProviderSpec {
  provider: ManagedProvider;
  displayName: string;
  preferredPortEnv: string;
  defaultPreferredPort: number;
  buildProxyEnv(): Record<string, string>;
  buildRoutedBaseUrl(rootUrl: string, model?: ProviderModel): string;
}

// ── Helper functions ─────────────────────────────────────────────

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw?.trim()) return fallback;
  const value = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

// ── Provider specs ───────────────────────────────────────────────

const PROVIDER_SPECS: Record<ManagedProvider, ManagedProviderSpec> = {
  "openai-codex": {
    provider: "openai-codex",
    displayName: "OpenAI Codex",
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
  },

  "opencode-go": {
    provider: "opencode-go",
    displayName: "OpenCode Go",
    preferredPortEnv: "PI_HEADROOM_OPENCODE_PORT",
    defaultPreferredPort: 8821,
    buildProxyEnv() {
      const upstream =
        process.env.PI_HEADROOM_OPENCODE_GO_UPSTREAM?.trim() ??
        "https://opencode.ai/zen/go";
      return {
        OPENAI_TARGET_API_URL: upstream,
        ANTHROPIC_TARGET_API_URL: upstream,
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
      throw new Error(
        `Unsupported opencode-go model API: ${String(model?.api ?? "(undefined)")}. ` +
        `Expected "anthropic-messages" or "openai-completions".`,
      );
    },
  },
};

// ── Public API ───────────────────────────────────────────────────

/**
 * All managed provider IDs in this per-Pi mode.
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
 * This returns the correct URL including /backend-api or /v1 suffixes.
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
 * Build the provider environment for the Headroom process.
 */
export function buildProviderEnvironment(provider: ManagedProvider): Record<string, string> {
  return PROVIDER_SPECS[provider].buildProxyEnv();
}

/**
 * Register a provider with Pi using the already-computed baseUrl.
 *
 * Important: The caller must compute the correct baseUrl via
 * routedBaseUrlForModel() and pass it in. This function does NOT
 * recompute it, which fixes the routing bug.
 */
export function registerProviderWithBaseUrl(
  pi: ExtensionAPI,
  provider: ManagedProvider,
  baseUrl: string,
  headers: Record<string, string>,
): void {
  pi.registerProvider(provider, {
    baseUrl,
    headers,
  });
}

/**
 * Check if the model's provider is managed by this extension.
 */
export function isManagedModel(
  model: { provider: string } | undefined,
): boolean {
  return managedProviderFor(model) !== undefined;
}
