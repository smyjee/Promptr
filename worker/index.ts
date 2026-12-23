/**
 * Worker entry. wrangler.jsonc routes only /api/* here (assets.run_worker_first);
 * every other path is served by the static asset server with dist/_headers.
 */
import { empty, handleEvent } from "./event";
import type { Env } from "./types";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/event") return handleEvent(request, env);
    return empty(404);
  },
};
