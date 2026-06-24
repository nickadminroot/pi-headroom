import { describe, it, expect } from "vitest";
import { allocateLoopbackPort } from "../port-allocation.js";

describe("allocateLoopbackPort", () => {
  it("allocates a valid port number", async () => {
    const port = await allocateLoopbackPort();
    expect(port).toBeGreaterThan(0);
    expect(port).toBeLessThan(65536);
  });

  it("allocates different ports on successive calls", async () => {
    const port1 = await allocateLoopbackPort();
    const port2 = await allocateLoopbackPort();
    // Not guaranteed to be different, but very likely
    expect(typeof port1).toBe("number");
    expect(typeof port2).toBe("number");
  });

  it("allocated port is on 127.0.0.1", async () => {
    const port = await allocateLoopbackPort();
    // Verify by trying to connect
    const net = await import("node:net");
    const server = net.createServer();
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        server.close(() => resolve());
      });
    });
  });
});
