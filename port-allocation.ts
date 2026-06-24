/**
 * Dynamic loopback port allocation.
 *
 * Allocates a random free port on 127.0.0.1 by briefly opening and closing
 * a TCP server. The port is released immediately so that Headroom can bind it.
 *
 * Race condition mitigation: spawnHeadroomProcess retries up to
 * maximumPortAttempts times if the port is taken by the time Headroom starts.
 */

import { createServer } from "node:net";

/**
 * Allocate a random free loopback port.
 *
 * The returned port is guaranteed to be on 127.0.0.1 and available at the
 * moment the server is closed. There is a small window between release and
 * Headroom binding — this is handled by the retry logic in spawnHeadroomProcess.
 */
export async function allocateLoopbackPort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    let settled = false;

    server.once("error", (err) => {
      if (settled) return;
      settled = true;
      reject(new Error(`Failed to allocate loopback port: ${err.message}`));
    });

    server.listen(0, "127.0.0.1", () => {
      if (settled) return;
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        settled = true;
        server.close(() => {
          reject(new Error("Failed to get allocated port from server address"));
        });
        return;
      }
      const port = addr.port;
      server.close(() => {
        if (settled) return;
        settled = true;
        resolve(port);
      });
    });
  });
}
