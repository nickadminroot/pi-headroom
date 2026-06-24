/**
 * Headroom CCR retrieval tool.
 *
 * Registers the `headroom_retrieve` Pi tool that allows models to
 * retrieve compressed code context from Headroom's Code Graph.
 */

import type { ExtensionAPI } from "./types.js";
import type { HeadroomSessionRuntime } from "./session-runtime.js";

/**
 * Build the headroom_retrieve tool configuration.
 */
export function buildHeadroomRetrieveTool(
  getRuntime: () => HeadroomSessionRuntime,
) {
  return {
    description:
      "Используй этот tool, когда в контексте присутствует Headroom CCR marker с hash и требуется восстановить исходное содержимое.",
    parameters: {
      hash: {
        type: "string",
        description: "Hash из Headroom CCR marker",
      },
      query: {
        type: "string",
        description:
          "Необязательный запрос для выбора релевантной части",
        optional: true,
      },
    },
    execute: async (
      args: Record<string, unknown>,
      _ctx: unknown,
    ): Promise<string> => {
      const hash = args.hash as string | undefined;
      const query = args.query as string | undefined;

      if (!hash) {
        return "Missing required parameter: hash";
      }

      const runtime = getRuntime();
      const cwd = process.cwd();

      // Ensure Headroom is ready
      await runtime.ensureReady(cwd);

      const port = runtime.getPort();
      if (!port) {
        return "Headroom is not running. Cannot retrieve CCR content.";
      }

      // Build request body
      const body: Record<string, string> = { hash };
      if (query) {
        body.query = query;
      }

      // Make HTTP request to Headroom proxy
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30_000);

      try {
        const response = await fetch(
          `http://127.0.0.1:${port}/v1/retrieve`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: controller.signal,
          },
        );

        if (response.status === 404) {
          return `Hash ${hash} not found in current Headroom session. The compressed content may not be available in this Code Graph.`;
        }

        if (!response.ok) {
          const text = await response.text().catch(() => "");
          return `Headroom retrieve failed (HTTP ${response.status}): ${text}`;
        }

        const result = (await response.json()) as { content?: string; text?: string };
        return result.content ?? result.text ?? JSON.stringify(result);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return "Headroom retrieve timed out after 30 seconds.";
        }
        return `Headroom retrieve error: ${error instanceof Error ? error.message : String(error)}`;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

/**
 * Register the headroom_retrieve tool with Pi.
 */
export function registerHeadroomRetrieveTool(
  pi: ExtensionAPI,
  getRuntime: () => HeadroomSessionRuntime,
): void {
  const tool = buildHeadroomRetrieveTool(getRuntime);
  pi.registerTool("headroom_retrieve", tool);
}
