import { spawn, type ChildProcess } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

export const BASE_URL = "http://localhost:3101";
let server: ChildProcess | undefined;

async function waitForServer(url: string, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Not up yet.
    }
    await sleep(400);
  }
  throw new Error(`server did not come up at ${url}`);
}

/**
 * Serves the production build for the browser suite. Requires `next build` to
 * have run first; `pnpm test:browser` does that for you.
 */
export async function setup(): Promise<void> {
  server = spawn("node_modules/.bin/next", ["start", "-p", "3101"], {
    stdio: "ignore",
    env: { ...process.env, NODE_USE_ENV_PROXY: "1" },
  });
  await waitForServer(BASE_URL);
}

export async function teardown(): Promise<void> {
  server?.kill("SIGTERM");
}
