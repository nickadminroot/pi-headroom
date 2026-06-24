import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { buildHeadroomRetrieveTool } from "../headroom-retrieve.js";
import { HeadroomSessionRuntime } from "../session-runtime.js";
import type { ExtensionCtx } from "../types.js";

describe("headroom_retrieve", () => {
  let server: Server;
  let port: number;

  beforeAll(async () => {
    // Create a fake Headroom server
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        if (req.url === "/v1/retrieve") {
          const data = JSON.parse(body);
          if (data.hash === "not-found") {
            res.writeHead(404);
            res.end(JSON.stringify({ error: "Hash not found" }));
          } else if (data.hash === "error") {
            res.writeHead(500);
            res.end("Internal server error");
          } else {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                content: `Retrieved content for ${data.hash}` + (data.query ? ` with query: ${data.query}` : ""),
              }),
            );
          }
        } else {
          // Health check
          res.writeHead(200);
          res.end("ok");
        }
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        port = typeof addr === "object" && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  function makeMockCtx(cwd?: string): ExtensionCtx {
    return {
      cwd: cwd ?? "C:\\test",
      model: undefined,
      ui: {
        notify: () => {},
        setStatus: () => {},
      },
    };
  }

  it("retrieves content successfully", async () => {
    const runtime = {
      ensureReady: async () => {},
      getPort: () => port,
      getCwd: () => "C:\\test",
    } as unknown as HeadroomSessionRuntime;

    const tool = buildHeadroomRetrieveTool(() => runtime);
    const result = await tool.execute({ hash: "abc123" }, makeMockCtx());
    expect(result).toBe("Retrieved content for abc123");
  });

  it("retrieves content with query", async () => {
    const runtime = {
      ensureReady: async () => {},
      getPort: () => port,
      getCwd: () => "C:\\test",
    } as unknown as HeadroomSessionRuntime;

    const tool = buildHeadroomRetrieveTool(() => runtime);
    const result = await tool.execute({ hash: "abc123", query: "test query" }, makeMockCtx());
    expect(result).toBe("Retrieved content for abc123 with query: test query");
  });

  it("handles 404 gracefully", async () => {
    const runtime = {
      ensureReady: async () => {},
      getPort: () => port,
      getCwd: () => "C:\\test",
    } as unknown as HeadroomSessionRuntime;

    const tool = buildHeadroomRetrieveTool(() => runtime);
    const result = await tool.execute({ hash: "not-found" }, makeMockCtx());
    expect(result).toContain("not found");
  });

  it("handles server errors", async () => {
    const runtime = {
      ensureReady: async () => {},
      getPort: () => port,
      getCwd: () => "C:\\test",
    } as unknown as HeadroomSessionRuntime;

    const tool = buildHeadroomRetrieveTool(() => runtime);
    const result = await tool.execute({ hash: "error" }, makeMockCtx());
    expect(result).toContain("failed");
  });

  it("handles missing hash", async () => {
    const runtime = {
      ensureReady: async () => {},
      getPort: () => port,
      getCwd: () => "C:\\test",
    } as unknown as HeadroomSessionRuntime;

    const tool = buildHeadroomRetrieveTool(() => runtime);
    const result = await tool.execute({}, makeMockCtx());
    expect(result).toContain("Missing required parameter");
  });
});
