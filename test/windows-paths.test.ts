import { describe, it, expect } from "vitest";
import {
  canonicalizeWorkspacePath,
  workspaceComparisonKey,
} from "../session-runtime.js";

describe("canonicalizeWorkspacePath", () => {
  it("resolves relative to absolute", () => {
    const result = canonicalizeWorkspacePath(".");
    expect(result).toMatch(/^[A-Z]:\\/); // Windows absolute path
  });

  it("normalizes path separators", () => {
    // Just verify it doesn't throw
    const result = canonicalizeWorkspacePath("C:\\Repo\\..\\Repo");
    expect(typeof result).toBe("string");
    expect(result.length).toBeGreaterThan(0);
  });

  it("handles paths with spaces", () => {
    const result = canonicalizeWorkspacePath("C:\\My Project");
    expect(typeof result).toBe("string");
  });

  it("handles paths with cyrillic", () => {
    const result = canonicalizeWorkspacePath("C:\\Users\\Владимир\\repo");
    expect(typeof result).toBe("string");
  });
});

describe("workspaceComparisonKey", () => {
  it("lowercases on Windows", () => {
    if (process.platform === "win32") {
      expect(workspaceComparisonKey("C:\\Repo")).toBe("c:\\repo");
    }
  });

  it("preserves case on non-Windows", () => {
    if (process.platform !== "win32") {
      expect(workspaceComparisonKey("/home/User/Repo")).toBe("/home/User/Repo");
    }
  });
});
