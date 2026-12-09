import { base } from "../../../scenes/greet.mjs";

export default {
  extensions: ["recover", "footer"],
  workspace: "greet",
  files: base,
  interruptWhen: ".demo-interrupted",
  capture: { role: "system", pattern: /This session was cut off mid-turn\.[\s\S]*?check the current state before repeating\./i },
  steps: [
    { think: 650, tools: [["read", { path: "greet.js" }]] },
    { think: 650, tools: [["bash", { command: "touch .demo-interrupted && sleep 15" }]] },
  ],
  resumeSteps: [
    { think: 1100, text: "The read finished. The shell call may have partly run. I would inspect the current working tree before trying it again." },
  ],
};
