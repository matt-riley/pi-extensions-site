import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const source = process.env.PI_EXTENSIONS_DIR ?? path.join(homedir(), ".pi", "agent", "extensions", "pi-extensions");
if (!source || !path.isAbsolute(source)) throw new Error("Set PI_EXTENSIONS_DIR to the pinned checkout");
await mkdir("/tmp/pi-video", { recursive: true });
const directory = await mkdtemp("/tmp/pi-video/getting-started-");
const home = path.join(directory, "home");
const agent = path.join(home, ".pi", "agent");
const project = path.join(directory, "demo");
const config = path.join(home, ".gitconfig");
await mkdir(agent, { recursive: true });
await mkdir(project, { recursive: true });
await writeFile(path.join(agent, "settings.json"), JSON.stringify({
  quietStartup: true, defaultProvider: "demo", defaultModel: "demo",
}));
await writeFile(path.join(agent, "models.json"), JSON.stringify({
  providers: {
    demo: {
      baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "fixture",
      models: [{ id: "demo", name: "demo", input: ["text"], contextWindow: 200000,
        maxTokens: 4000, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    },
  },
}));
execFileSync("git", ["config", "--file", config,
  "url." + source + ".insteadOf", "https://github.com/matt-riley/pi-extensions"]);
execFileSync("git", ["config", "--file", config, "advice.detachedHead", "false"]);
const env = {
  HOME: home,
  XDG_CONFIG_HOME: home,
  GIT_CONFIG_GLOBAL: config,
  PI_CODING_AGENT_DIR: agent,
  PI_CODING_AGENT_SESSION_DIR: path.join(directory, "sessions"),
  PI_TELEMETRY: "0",
  PI_OFFLINE: "1",
  ...(process.env.PI_VIDEO_NPM_OFFLINE === "1" && { NPM_CONFIG_OFFLINE: "true" }),
  NPM_CONFIG_AUDIT: "false",
  NPM_CONFIG_FUND: "false",
  NPM_CONFIG_UPDATE_NOTIFIER: "false",
  NPM_CONFIG_CACHE: path.join("/tmp/pi-video", "npm-cache"),
};
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
for (const [name, value] of Object.entries(env)) console.log("export " + name + "=" + quote(value));
console.log("cd " + quote(project));
