import original from "../../../scenes/done-gate.mjs";

const { ".pi/verify": verify, ...files } = original.files;
const recipe = {
  path: ".pi/verify/SKILL.md",
  content: "# Verify greet\n\nRun `npm run check` to test the CLI and exercise every runnable example.\n",
};
const manifest = JSON.parse(files["package.json"]);
manifest.scripts.check = "sh scripts/check.sh";

export default {
  ...original,
  files: {
    ...files,
    "package.json": JSON.stringify(manifest, null, 2) + "\n",
    [recipe.path]: recipe.content,
    "scripts/check.sh": verify,
  },
  steps: [
    ...original.steps.slice(0, 2),
    { think: 4900, tools: [["read", { path: recipe.path }]] },
    { think: 750, tools: [["bash", { command: "npm run check" }]] },
    {
      think: 700,
      text:
        "Added `examples/shout.js`, a runnable `--shout` example.\n\n" +
        "[[Passed]] `npm run check`: the tests pass and `examples/shout.js` prints `HELLO, ADA!`.",
    },
  ],
};
