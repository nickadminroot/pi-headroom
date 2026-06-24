/**
 * Headroom CCR retrieval tool.
 *
 * Registers the `headroom_retrieve` Pi tool that allows models to
 * retrieve compressed code context from Headroom's Code Graph.
 *
 * Note: The actual Pi tool registration API may differ. This module
 * provides the tool logic. The exact integration depends on the Pi
 * extension API surface, which should be verified against the real
 * @earendil-works/pi-coding-agent types.
 */

import type { ExtensionAPI, ExtensionCtx } from "./types.js";
import type { HeadroomSessionRuntime } from "./session-runtime.js";
import { canonicalizeWorkspacePath } from "./session-runtime.js";

/**
 * Build the headroom_retrieve tool configuration.
 *
 * The execute function receives:
 * - args: the tool parameters (hash, optional query)
 * - ctx: the Pi extension context with cwd, ui, model, etc.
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
      ctx: unknown,
    ): Promise<string> => {
      // Cast ctx to ExtensionCtx — Pi passes the real context here
      const extensionCtx = ctx as ExtensionCtx;
      const hash = args.hash as string | undefined;
      const query = args.query as string | undefined;

      if (!hash) {
        return "Missing required parameter: hash";
      }

      const runtime = getRuntime();

      // Use ctx.cwd if available, fallback to process.cwd()
      // ctx.cwd is the actual Pi working directory
      const cwd = extensionCtx.cwd ?? process.cwd();
      const canonicalCwd = canonicalizeWorkspacePath(cwd);

      // Ensure Headroom is ready for this cwd
      await runtime.ensureReady(canonicalCwd);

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
          return `Hash ${hash} not found in current Headroom session (cwd: ${canonicalCwd}). The compressed content may not be available in this Code Graph.`;
        }

        if (!response.ok) {
          const text = await response.text().catch(() => "");
          return `Headroom retrieve failed (HTTP ${response.status}): ${text}`;
        }

        // Parse response — try multiple field names
        const result = (await response.json()) as Record<string, unknown>;

        // Check common response formats
        const content =
          result.content ??
          result.text ??
          result.original_content ??
          result.results;

        if (typeof content === "string") {
          return content;
        }
        if (Array.isArray(content) && content.length > 0) {
          // If results is an array, join them
          return content
            .map((item: unknown) =>
              typeof item === "string" ? item : JSON.stringify(item),
            )
            .join("\n---\n");
        }

        return JSON.stringify(result);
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
