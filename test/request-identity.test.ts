import { describe, it, expect } from "vitest";
import { buildHeadroomHeaders, resolveUserId } from "../request-identity.js";

describe("buildHeadroomHeaders", () => {
  it("builds correct headers", () => {
    const headers = buildHeadroomHeaders({
      cwd: "C:\\src\\project",
      userId: "testuser",
      sessionId: "pi-12345-test",
    });

    expect(headers["x-headroom-cwd"]).toBe("C:\\src\\project");
    expect(headers["x-headroom-user-id"]).toBe("testuser");
    expect(headers["x-headroom-session-id"]).toBe("pi-12345-test");
  });

  it("includes project ID when set", () => {
    process.env.PI_HEADROOM_PROJECT_ID = "my-project";
    try {
      const headers = buildHeadroomHeaders({
        cwd: "C:\\src\\project",
        userId: "testuser",
        sessionId: "pi-12345-test",
      });
      expect(headers["x-headroom-project-id"]).toBe("my-project");
    } finally {
      delete process.env.PI_HEADROOM_PROJECT_ID;
    }
  });

  it("does not include project ID when not set", () => {
    delete process.env.PI_HEADROOM_PROJECT_ID;
    const headers = buildHeadroomHeaders({
      cwd: "C:\\src\\project",
      userId: "testuser",
      sessionId: "pi-12345-test",
    });
    expect(headers["x-headroom-project-id"]).toBeUndefined();
  });
});

describe("resolveUserId", () => {
  it("uses PI_HEADROOM_USER_ID when set", () => {
    process.env.PI_HEADROOM_USER_ID = "custom-user";
    try {
      expect(resolveUserId()).toBe("custom-user");
    } finally {
      delete process.env.PI_HEADROOM_USER_ID;
    }
  });

  it("uses USERNAME env when PI_HEADROOM_USER_ID not set", () => {
    delete process.env.PI_HEADROOM_USER_ID;
    const username = process.env.USERNAME;
    if (username) {
      expect(resolveUserId()).toBe(username);
    }
  });

  it("returns a string", () => {
    const userId = resolveUserId();
    expect(typeof userId).toBe("string");
    expect(userId.length).toBeGreaterThan(0);
  });
});
