import { base } from "../../../scenes/greet.mjs";

export default {
  extensions: ["budget", "footer"],
  workspace: "greet",
  files: base,
  steps: [
    { think: 650, tools: [["read", { path: "greet.js" }]] },
    { think: 650, tools: [["read", { path: "cli.js" }]] },
    { think: 450, text: "The helper is in greet.js. I stopped before reading the caller." },
  ],
};
