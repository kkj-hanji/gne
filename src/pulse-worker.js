/**
 * GNDEC Pulse Worker entrypoint.
 *
 * Kept outside temp/gndec-pulse so the Pulse app has no server/Cloudflare
 * references. The Worker serves the static Pulse PWA from the ASSETS binding,
 * overlays validated auto-refreshed snapshots from the separate PULSE_DATA KV
 * binding, and refreshes official notices from a Cron Trigger. On any KV or
 * network failure the bundled static snapshot is served unchanged.
 */

import { handlePulseRequest } from "./pulse-core.js";
import { refreshPulseScheduled } from "./pulse-refresh.js";

export default {
  fetch(request, env, ctx) {
    return handlePulseRequest(request, env, ctx);
  },
  scheduled(event, env, ctx) {
    const task = refreshPulseScheduled(env);
    if (ctx?.waitUntil) ctx.waitUntil(task);
    return task;
  }
};
