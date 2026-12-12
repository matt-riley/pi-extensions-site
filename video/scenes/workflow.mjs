import { base, plan, source } from "./greet.mjs";

export default {
  prompts: true,
  extensions: ["footer", "toasts", "emphasis"],
  workspace: "greet",
  files: { ...base, ".pi/PLAN.md": plan },
  steps: [
    { think: 800, tools: [["read", { path: ".pi/PLAN.md" }]] },
    { think: 1500, tools: [["read", { path: "greet.js" }]] },
    { think: 1400, tools: [["write", { path: "greet.test.js", content: source.testShout }]] },
    { think: 950, tools: [["bash", { command: "npm test" }]] },
    {
      think: 1200,
      text: "The new test fails. Expected `HELLO, ADA!`, got `Hello, Ada!`.\n\nNext, implement the shout option and pass it through the CLI.",
    },
  ],
};
