import { base } from "../../../scenes/greet.mjs";

export default {
  extensions: ["checkpoint", "footer"],
  workspace: "greet",
  files: base,
  steps: [
    { think: 650, tools: [["write", { path: "greet.js", content: "export const greet = (name) => `Welcome, ${name}!`;\n" }]] },
    { think: 450, text: "The greeting now starts with Welcome." },
  ],
};
