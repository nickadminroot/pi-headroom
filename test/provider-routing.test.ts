import { describe, it, expect } from "vitest";
import { routedBaseUrlForModel, providerIds, isManagedProvider } from "../provider-registry.js";
import type { ProviderModel } from "../types.js";

describe("routedBaseUrlForModel", () => {
  const rootUrl = "http://127.0.0.1:19000";

  describe("openai-codex", () => {
    it("routes to /backend-api", () => {
      const result = routedBaseUrlForModel("openai-codex", rootUrl);
      expect(result).toBe("http://127.0.0.1:19000/backend-api");
    });
  });

  describe("opencode-go", () => {
    it("routes to root for anthropic-messages", () => {
      const model: ProviderModel = {
        provider: "opencode-go",
        api: "anthropic-messages",
      };
      const result = routedBaseUrlForModel("opencode-go", rootUrl, model);
      expect(result).toBe("http://127.0.0.1:19000");
    });

    it("routes to /v1 for openai-completions", () => {
      const model: ProviderModel = {
        provider: "opencode-go",
        api: "openai-completions",
      };
      const result = routedBaseUrlForModel("opencode-go", rootUrl, model);
      expect(result).toBe("http://127.0.0.1:19000/v1");
    });

    it("throws for unknown api", () => {
      const model: ProviderModel = {
        provider: "opencode-go",
        api: "unknown-api",
      };
      expect(() => routedBaseUrlForModel("opencode-go", rootUrl, model)).toThrow(
        "Unsupported opencode-go model API: unknown-api",
      );
    });

    it("throws when api is undefined", () => {
      const model: ProviderModel = {
        provider: "opencode-go",
      };
      expect(() => routedBaseUrlForModel("opencode-go", rootUrl, model)).toThrow(
        "Unsupported opencode-go model API: (undefined)",
      );
    });
  });
});

describe("providerIds", () => {
  it("includes openai-codex and opencode-go", () => {
    const ids = providerIds();
    expect(ids).toContain("openai-codex");
    expect(ids).toContain("opencode-go");
  });

  it("only includes openai-codex and opencode-go", () => {
    const ids = providerIds();
    expect(ids).toHaveLength(2);
  });
});

describe("isManagedProvider", () => {
  it("returns true for openai-codex and opencode-go", () => {
    expect(isManagedProvider("openai-codex")).toBe(true);
    expect(isManagedProvider("opencode-go")).toBe(true);
  });

  it("returns false for old providers", () => {
    expect(isManagedProvider("openai")).toBe(false);
    expect(isManagedProvider("anthropic")).toBe(false);
    expect(isManagedProvider("google")).toBe(false);
    expect(isManagedProvider("unknown-provider")).toBe(false);
  });
});
