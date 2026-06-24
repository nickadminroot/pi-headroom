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

    it("routes to root for unknown api (default)", () => {
      const model: ProviderModel = {
        provider: "opencode-go",
      };
      const result = routedBaseUrlForModel("opencode-go", rootUrl, model);
      expect(result).toBe("http://127.0.0.1:19000");
    });
  });

  describe("existing providers", () => {
    it("routes openai to /v1", () => {
      const result = routedBaseUrlForModel("openai", rootUrl);
      expect(result).toBe("http://127.0.0.1:19000/v1");
    });

    it("routes anthropic to root", () => {
      const result = routedBaseUrlForModel("anthropic", rootUrl);
      expect(result).toBe("http://127.0.0.1:19000");
    });

    it("routes google to /v1beta", () => {
      const result = routedBaseUrlForModel("google", rootUrl);
      expect(result).toBe("http://127.0.0.1:19000/v1beta");
    });
  });
});

describe("providerIds", () => {
  it("includes openai-codex and opencode-go", () => {
    const ids = providerIds();
    expect(ids).toContain("openai-codex");
    expect(ids).toContain("opencode-go");
  });

  it("includes existing providers", () => {
    const ids = providerIds();
    expect(ids).toContain("openai");
    expect(ids).toContain("anthropic");
    expect(ids).toContain("google");
  });
});

describe("isManagedProvider", () => {
  it("returns true for known providers", () => {
    expect(isManagedProvider("openai-codex")).toBe(true);
    expect(isManagedProvider("opencode-go")).toBe(true);
    expect(isManagedProvider("openai")).toBe(true);
  });

  it("returns false for unknown providers", () => {
    expect(isManagedProvider("unknown-provider")).toBe(false);
  });
});
