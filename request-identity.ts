/**
 * Request identity headers for Headroom.
 *
 * Each request to Headroom carries headers that identify the current
 * Pi session, user, and working directory.
 */

import { userInfo } from "node:os";
import type { PiRequestIdentity } from "./types.js";

/**
 * Build Headroom request identity headers.
 *
 * Headers:
 * - x-headroom-cwd: canonical Windows path of the current working directory
 * - x-headroom-user-id: username
 * - x-headroom-session-id: current Pi session identifier
 * - x-headroom-project-id: optional, only if PI_HEADROOM_PROJECT_ID is set
 */
export function buildHeadroomHeaders(
  identity: PiRequestIdentity,
): Record<string, string> {
  const headers: Record<string, string> = {
    "x-headroom-cwd": identity.cwd,
    "x-headroom-user-id": identity.userId,
    "x-headroom-session-id": identity.sessionId,
  };

  const projectId = process.env.PI_HEADROOM_PROJECT_ID?.trim();
  if (projectId) {
    headers["x-headroom-project-id"] = projectId;
  }

  return headers;
}

/**
 * Resolve the current user ID.
 *
 * Priority:
 * 1. PI_HEADROOM_USER_ID env
 * 2. USERNAME env
 * 3. os.userInfo().username
 * 4. "unknown-user"
 */
export function resolveUserId(): string {
  const envUserId = process.env.PI_HEADROOM_USER_ID?.trim();
  if (envUserId) return envUserId;

  const envUsername = process.env.USERNAME?.trim();
  if (envUsername) return envUsername;

  try {
    const info = userInfo();
    if (info.username) return info.username;
  } catch {
    // userInfo can fail on some systems
  }

  return "unknown-user";
}
