import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import sirv from "sirv";
import { build } from "../../scripts/build-site.mjs";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));
const cli = path.join(root, "node_modules/@antithesishq/bombadil/bin/bombadil.js");
const specification = path.join(root, "tests/bombadil/site.mjs");
let temporary, server, origin;

beforeAll(async () => {
  await mkdir(path.join(root, "test-results/bombadil"), { recursive: true });
  temporary = await mkdtemp(path.join(tmpdir(), "pi-site-browser-"));
  await build({ out: temporary }); // Use content.lock, just like the production build.
  server = createServer(sirv(temporary));
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
}, 120_000);

afterAll(async () => {
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  if (temporary) await rm(temporary, { recursive: true, force: true });
});

for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 375, 812]]) {
  test.concurrent(`Bombadil explores the built site at ${name} size`, async () => {
    const output = path.join(root, "test-results/bombadil", name);
    try {
      const startPage = name === "mobile" ? "/prompts/upgrade/" : "/extensions/affected/";
      await run(process.execPath, [cli, "browser", "test", origin + startPage, specification,
        "--headless", "--exit-on-violation", "--time-limit", "30s",
        "--width", String(width), "--height", String(height),
        "--output-path", output, "--output-path-overwrite",
      ], { cwd: root, timeout: 120_000, maxBuffer: 10 * 1024 * 1024 });
    } catch (error) {
      throw new Error(`Bombadil ${name} failed. Inspect ${output}\n${error.stdout ?? ""}\n${error.stderr ?? ""}`, { cause: error });
    }
    // Require a recorded exploration, so a successful no-op cannot pass the suite.
    // 0.8.0 writes a binary trace file; JSONL comes from `bombadil trace --json`.
    const { stdout } = await run(process.execPath, [cli, "trace", "--json", output], {
      cwd: root, maxBuffer: 10 * 1024 * 1024,
    });
    // 0.8.1 ends the JSON trace with an { action, error } record (no metadata)
    // when no state follows the last action, e.g. at the time limit.
    const trace = stdout.trim().split("\n").map((line) => JSON.parse(line))
      .filter((record) => record.metadata !== undefined);
    expect(trace.some((record) => record.metadata.action !== null)).toBe(true);
    expect(trace.flatMap((record) => record.metadata.violations)).toEqual([]);
  }, 125_000);
}
