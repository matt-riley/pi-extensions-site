// Stage a local-only edition. No manifest updates, uploads or changes to the live captions.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { introChapters, TOTAL_FRAMES } from "../src/timeline.ts";
import { FPS } from "../src/theme.ts";
import { build } from "../../scripts/build-site.mjs";

const dir = path.resolve(import.meta.dirname, "..");
const out = path.join(dir, "out");
const file = (suffix: string) => path.join(out, "ship-a-feature." + suffix);
const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: "utf8" });
const seconds = Number(
  run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file("mp4")]),
);
if (Math.abs(seconds - TOTAL_FRAMES / FPS) > 0.1) throw Error("Render the current timeline before staging.");
run(process.execPath, [path.join(dir, "scripts/captions.ts"), file("en.vtt")]);
run("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-ss",
  "2",
  "-i",
  file("mp4"),
  "-frames:v",
  "1",
  "-q:v",
  "2",
  file("jpg"),
]);

const chapters = introChapters();
const metadata = [
  ";FFMETADATA1",
  ...[{ label: "Ship a feature", start: 0 }, ...chapters].map(
    (c, i) =>
      `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(c.start * 1000)}\nEND=${Math.round((chapters[i]?.start ?? seconds) * 1000)}\ntitle=${c.label}`,
  ),
];
writeFileSync(file("ffmeta"), metadata.join("\n") + "\n");
run("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-i",
  file("mp4"),
  "-i",
  file("ffmeta"),
  "-i",
  file("en.vtt"),
  "-map",
  "0:v",
  "-map",
  "0:a",
  "-map",
  "2:s",
  "-map_chapters",
  "1",
  "-c",
  "copy",
  "-c:s",
  "mov_text",
  "-metadata:s:s:0",
  "language=eng",
  "-movflags",
  "+faststart",
  file("chaptered.mp4"),
]);
const introPreview = {
  chapters,
  movie: readFileSync(file("chaptered.mp4")),
  poster: readFileSync(file("jpg")),
  captions: readFileSync(file("en.vtt")),
};
await build({ out: path.join(dir, "../dist"), introPreview });
console.log("Local homepage ready", chapters);
