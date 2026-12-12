import { base, fixed } from "./greet.mjs";

// Demonstrate the decision with an isolated stand-in for Lore. Never write user memory.
const lesson = "Test the CLI with flags before the name. Unit tests alone missed the argv bug.";
export default {
  prompts: true,
  extensions: ["footer", "toasts", "emphasis"],
  workspace: "greet",
  files: { ...base, ...fixed, "demo-notes.txt": "" },
  steps: [
    { think: 1200, tools: [["bash", { command: "node cli.js --shout Ada" }]] },
    {
      think: 1700,
      say: "The unit test missed an argument parsing bug. Check the demo notes first.",
      tools: [
        ["bash", { command: "grep -i 'CLI with flags' demo-notes.txt || echo 'No matching demo note'" }],
      ],
    },
    { think: 2300, tools: [["write", { path: "demo-notes.txt", content: lesson + "\n" }]] },
    {
      think: 900,
      text:
        "Saved one lesson in the demo notes.\n\n" +
        lesson +
        "\n\nNext time, run `node cli.js --shout Ada` alongside `npm test`.",
    },
  ],
};
