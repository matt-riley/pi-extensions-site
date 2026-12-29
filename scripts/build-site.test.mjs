import { JSDOM } from "jsdom";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, vi } from "vitest";
import { promisify } from "node:util";
import { build, discover, rewriteHref } from "./build-site.mjs";
import { renderLanding, renderPage } from "./site/template.mjs";

const ALPHA = `# fixture-alpha

Alpha extension. See [beta](../beta/README.md), [playbooks](./playbooks) and
[the site](https://example.com/docs).

| Option | Meaning |
| --- | --- |
| one | First |
`;

async function write(root, file, body) {
  const target = path.join(root, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, body);
}

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "pi-extensions-site-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, "content");
  const { origin, videos } = JSON.parse(await readFile(new URL("../video/manifest.json", import.meta.url), "utf8"));
  const intro = videos["/"];
  await write(root, "video/manifest.json", JSON.stringify({ origin, videos: { "/": intro } }));
  await write(root, intro.captions, await readFile(new URL(`../${intro.captions}`, import.meta.url)));
  await write(source, "package.json", JSON.stringify({ name: "fixture", description: "Fixture collection." }));
  await write(source, "README.md", "# Fixture collection\n\nStart with [alpha](./packages/alpha/README.md).\n");
  await write(source, "packages/alpha/package.json", JSON.stringify({ name: "fixture-alpha", description: "Alpha does things." }));
  await write(source, "packages/alpha/README.md", ALPHA);
  await write(source, "packages/alpha/playbooks/step.md", "1. step\n");
  await write(source, "packages/beta/package.json", JSON.stringify({ name: "fixture-beta", description: "Beta does other things." }));
  await write(source, "packages/beta/README.md", "# fixture-beta\n\nBeta extension.\n");
  await write(source, "docs/guide.md", "# Guide page\n\nBack to [alpha](../packages/alpha/README.md).\n");
  await write(source, "prompts/thing.md", "---\ndescription: Do the thing\nargument-hint: \"[x]\"\n---\nRun it.\n");
  await write(source, ".agents/skills/z-skill/SKILL.md", "---\nname: z-skill\ndescription: The z skill\n---\n\n# Z skill\n\nBody.\n");
  await write(source, "schemas/settings.schema.json", JSON.stringify({
    $id: "https://pi-extensions.mattriley.tools/schemas/settings.schema.json",
    title: "pi-extensions settings",
  }) + "\n");
  return { root, source, out: path.join(root, "dist") };
}

async function htmlFiles(dir) {
  const entries = await readdir(dir, { recursive: true });
  return entries.filter((entry) => entry.endsWith(".html")).map((entry) => path.join(dir, entry));
}

async function writeAlphaVideo(root, recorded) {
  const captions = "WEBVTT\n\n00:00.000 --> 00:02.000\nAlpha in action.\n";
  await write(root, "video/captions/extensions/alpha.en.vtt", captions);
  await write(root, "video/manifest.json", JSON.stringify({
    origin: "https://pi-extensions-media.mattriley.tools",
    videos: {
      "/extensions/alpha/": {
        webm: { key: "videos/extensions/alpha/0123456789.webm", bytes: 100 },
        mp4: { key: "videos/extensions/alpha/abcdef0123.mp4", bytes: 120 },
        poster: { key: "videos/extensions/alpha/9876543210.jpg", bytes: 30 },
        captions: "video/captions/extensions/alpha.en.vtt", seconds: 3,
        recorded,
      },
    },
  }));
  return captions;
}

test("manifest videos appear after the page h1 with remote sources and hashed same-origin captions", async (t) => {
  const { root, source, out } = await fixture(t);
  const captions = await writeAlphaVideo(root, { content_sha: "a".repeat(40), package_tree: "b".repeat(40) });
  await build({ root, source, out });
  const alpha = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.equal([...alpha.matchAll(/<video\b/g)].length, 1);
  assert.match(alpha, /<\/h1>\s*<figure class="page-video">/);
  assert.match(alpha, /<video controls preload="none" playsinline/);
  for (const [key, type] of [["0123456789.webm", "video/webm"], ["abcdef0123.mp4", "video/mp4"]]) {
    assert.ok(alpha.includes(`<source src="https://pi-extensions-media.mattriley.tools/videos/extensions/alpha/${key}" type="${type}"`));
  }
  assert.match(alpha, /poster="https:\/\/pi-extensions-media\.mattriley\.tools\/videos\/extensions\/alpha\/9876543210\.jpg"/);
  const hash = createHash("sha256").update(captions).digest("hex").slice(0, 10);
  assert.ok(alpha.includes(`<track kind="captions" src="/assets/video/extensions/alpha.en.vtt?v=${hash}"`));
  assert.equal(await readFile(path.join(out, "assets/video/extensions/alpha.en.vtt"), "utf8"), captions);
  const beta = await readFile(path.join(out, "extensions/beta/index.html"), "utf8");
  assert.doesNotMatch(beta, /<video\b/);
  assert.doesNotMatch(alpha, /<script\b/i);
  assert.doesNotMatch(alpha.match(/<video\b[\s\S]*?<\/video>/i)[0], /\b(?:autoplay|crossorigin)\b/i);
});

test("a mismatched package tree warns and the build still embeds the video", async (t) => {
  const { root, source, out } = await fixture(t);
  const run = promisify(execFile);
  const git = (...args) => run("git", ["-C", source, ...args]);
  const commit = (message) => git(
    "-c", "commit.gpgsign=false", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "commit", "--quiet", "-m", message,
  );
  await git("init", "--quiet");
  await git("add", ".");
  await commit("Record alpha");
  const { stdout } = await git("rev-parse", "HEAD", "HEAD:packages/alpha");
  const [contentSha, packageTree] = stdout.trim().split("\n");
  await writeAlphaVideo(root, { content_sha: contentSha, package_tree: packageTree });

  const summaryFile = path.join(root, "step-summary.md");
  const existingSummary = "## Existing build notes\n";
  await writeFile(summaryFile, existingSummary);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  t.onTestFinished(() => warn.mockRestore());
  await build({ root, source, out, summaryFile });
  assert.deepEqual(warn.mock.calls, []);
  assert.equal(await readFile(summaryFile, "utf8"), existingSummary);

  await write(source, "packages/alpha/README.md", `${ALPHA}\nUpdated alpha behavior.\n`);
  await git("add", "packages/alpha/README.md");
  await commit("Update alpha");

  await build({ root, source, out, summaryFile });
  assert.deepEqual(warn.mock.calls, [
    [`stale video: /extensions/alpha/ (packages/alpha changed since ${packageTree.slice(0, 7)})`],
  ]);
  assert.equal(await readFile(summaryFile, "utf8"), existingSummary +
    "\n## Stale demo warnings\n\n" +
    '- <a href="https://pi-extensions.mattriley.tools/extensions/alpha/">/extensions/alpha/</a>, ' +
    `<code>packages/alpha</code> changed since <code>${packageTree.slice(0, 7)}</code>.\n`);
  const alpha = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.match(alpha, /Updated alpha behavior\./);
  assert.match(alpha, /<video\b/);

  const manifestFile = path.join(root, "video/manifest.json");
  const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
  const entry = manifest.videos["/extensions/alpha/"];
  const verified = (await git("rev-parse", "HEAD", "HEAD:packages/alpha")).stdout.trim().split("\n");
  entry.verified = { content_sha: verified[0], package_tree: verified[1] };
  await writeFile(manifestFile, JSON.stringify(manifest));

  warn.mockClear();
  await build({ root, source, out });
  assert.deepEqual(warn.mock.calls, []);

  await write(source, "packages/beta/README.md", "# Beta\n\nUnrelated update.\n");
  await git("add", ".");
  await commit("Update beta");
  await build({ root, source, out });
  assert.deepEqual(warn.mock.calls, []);

  await write(source, "packages/alpha/README.md", `${ALPHA}\nA newer alpha workflow.\n`);
  await git("add", ".");
  await commit("Change the verified workflow");
  await build({ root, source, out });
  assert.deepEqual(warn.mock.calls, [
    [`stale video: /extensions/alpha/ (packages/alpha changed since ${verified[1].slice(0, 7)})`],
  ]);
  assert.deepEqual(JSON.parse(await readFile(manifestFile, "utf8")).videos["/extensions/alpha/"].recorded,
    { content_sha: contentSha, package_tree: packageTree });
});

test("an empty manifest omits the intro section and page video embeds", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(root, "video/manifest.json", JSON.stringify({ origin: "https://pi-extensions-media.mattriley.tools", videos: {} }));
  await build({ root, source, out });
  const landing = await readFile(path.join(out, "index.html"), "utf8");
  assert.doesNotMatch(landing, /id="intro"|<video\b/);
  assert.equal(existsSync(path.join(out, "assets/video")), false);
  assert.doesNotMatch(await readFile(path.join(out, "extensions/alpha/index.html"), "utf8"), /<video\b/);
});

test("unknown manifest pages fail before changing existing build output", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(root, "video/manifest.json", JSON.stringify({ origin: "https://pi-extensions-media.mattriley.tools", videos: { "/missing/": {} } }));
  await write(out, "keep.txt", "previous build");
  await assert.rejects(build({ root, source, out }), { message: "unknown video page: /missing/" });
  assert.equal(await readFile(path.join(out, "keep.txt"), "utf8"), "previous build");
});

test("caption changes get a new URL hash and malformed VTT fails before output changes", async (t) => {
  const { root, source, out } = await fixture(t);
  const manifest = JSON.parse(await readFile(path.join(root, "video/manifest.json"), "utf8"));
  const file = manifest.videos["/"].captions;
  await write(root, file, "WEBVTT\n\nFirst narration.\n");
  await build({ root, source, out });
  const before = await readFile(path.join(out, "index.html"), "utf8");
  await write(root, file, "WEBVTT\n\nChanged narration.\n");
  await build({ root, source, out });
  const after = await readFile(path.join(out, "index.html"), "utf8");
  const track = (html) => html.match(/<track[^>]*src="([^"]+)"/)[1];
  assert.notEqual(track(before), track(after));
  assert.equal(await readFile(path.join(out, "assets/video/intro.en.vtt"), "utf8"), "WEBVTT\n\nChanged narration.\n");
  await write(root, file, "not WebVTT");
  await assert.rejects(build({ root, source, out }), { message: `${file}: captions must start with WEBVTT` });
  assert.equal(await readFile(path.join(out, "index.html"), "utf8"), after);
});

test("the offline SEO audit accepts remote media and checks local posters and captions", async (t) => {
  const { root, source, out } = await fixture(t);
  await build({ root, source, out });
  const guard = path.join(root, "offline.mjs");
  await writeFile(guard, 'globalThis.fetch = () => { throw new Error("SEO audit must stay offline"); };\n');
  const run = promisify(execFile);
  const args = ["--import", guard, new URL("../.pi/verify/seo.mjs", import.meta.url).pathname, out];
  const result = await run(process.execPath, args);
  assert.match(result.stdout, /Passed: robots, social metadata/);
  const file = path.join(out, "index.html");
  const landing = await readFile(file, "utf8");
  const missingPoster = landing.replace(/poster="[^"]+"/, 'poster="/missing-poster.jpg"');
  assert.notEqual(missingPoster, landing);
  await writeFile(file, missingPoster);
  await assert.rejects(run(process.execPath, args), (error) => {
    assert.match(error.stderr, /missing-poster\.jpg/);
    return true;
  });
  await writeFile(file, landing);
  await rm(path.join(out, "assets/video/intro.en.vtt"));
  await assert.rejects(run(process.execPath, args), (error) => {
    assert.match(error.stderr, /intro\.en\.vtt/);
    return true;
  });
});

test("every packages/ directory becomes a page and a landing catalogue entry", async (t) => {
  const { root, source, out } = await fixture(t);
  await build({ root, source, out });
  const landing = await readFile(path.join(out, "index.html"), "utf8");
  assert.match(landing, /<title>pi-extensions<\/title>/);
  const alphaTitle = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.match(alphaTitle, /<title>fixture-alpha — pi-extensions<\/title>/);
  for (const name of ["alpha", "beta"]) {
    assert.ok(existsSync(path.join(out, "extensions", name, "index.html")), `${name} page exists`);
    assert.match(landing, new RegExp(`href="/extensions/${name}/"`));
  }

  await write(source, "packages/gamma/package.json", JSON.stringify({ name: "fixture-gamma", description: "Gamma is new." }));
  await write(source, "packages/gamma/README.md", "# fixture-gamma\n\nGamma extension.\n");
  await build({ root, source, out });

  const rebuilt = await readFile(path.join(out, "index.html"), "utf8");
  assert.equal(rebuilt.match(/class="extension-entry"/g)?.length, 3);
  assert.match(rebuilt, /href="\/extensions\/gamma\/"/);
  assert.ok(existsSync(path.join(out, "extensions/gamma/index.html")));

  assert.ok(existsSync(path.join(out, "getting-started/index.html")));
  assert.ok(existsSync(path.join(out, "skills/z-skill/index.html")));
  assert.ok(existsSync(path.join(out, "prompts/thing/index.html")));
});

test("the landing page embeds R2 intro assets and ships only same-origin captions", async (t) => {
  const { root, source, out } = await fixture(t);
  await build({ root, source, out });
  const landing = await readFile(path.join(out, "index.html"), "utf8");
  const video = landing.match(/<video\b[^>]*>[\s\S]*?<\/video>/)?.[0];
  assert.ok(video, "the landing has a <video>");
  assert.match(video, /\bcontrols\b/);
  assert.match(video, /preload="none"/, "video bytes are not preloaded");
  const manifest = JSON.parse(await readFile(new URL("../video/manifest.json", import.meta.url), "utf8"));
  const intro = manifest.videos["/"];
  const controls = new JSDOM(landing).window.document.querySelectorAll(".chapters button");
  assert.deepEqual([...controls].map(button => ({ label: button.textContent, start: Number(button.dataset.seek) })),
    intro.chapters ?? []);
  for (const [field, type] of [["webm", "video/webm"], ["mp4", "video/mp4"]]) {
    assert.ok(video.includes(`<source src="${manifest.origin}/${intro[field].key}" type="${type}"`));
  }
  assert.ok(video.includes(`poster="${manifest.origin}/${intro.poster.key}"`));
  assert.match(video, /<track kind="captions" src="\/assets\/video\/intro\.en\.vtt\?v=[0-9a-f]{10}" srclang="en"/);
  assert.ok(
    landing.indexOf('id="intro"') < landing.indexOf('id="extensions"'),
    "the video comes before the extension catalogue",
  );
  assert.equal([...video.matchAll(/https:\/\/pi-extensions-media\.mattriley\.tools\//g)].length, 3);
  for (const file of ["intro.webm", "intro.mp4", "intro-poster.jpg"]) {
    assert.equal(existsSync(path.join(out, "assets/video", file)), false, `${file} is served by R2`);
  }
  const captions = await readFile(path.join(out, "assets/video/intro.en.vtt"), "utf8");
  assert.match(captions, /^WEBVTT\n/);
});

test("pages link assets by content hash, so a deploy never pairs new HTML with a cached stylesheet", async (t) => {
  // Assets are cached for hours under a fixed name. Unversioned, the intro video shipped as new
  // HTML against a browser's cached style.css and rendered at its full 1920px width.
  const { root, source, out } = await fixture(t);
  await build({ root, source, out });
  const version = async (file) =>
    createHash("sha256").update(await readFile(path.join(out, "assets", file))).digest("hex").slice(0, 10);
  const css = await version("style.css");
  for (const page of await htmlFiles(out)) {
    const html = await readFile(page, "utf8");
    assert.match(html, new RegExp(`<link rel="stylesheet" href="/assets/style\\.css\\?v=${css}" />`), page);
  }
  const landing = await readFile(path.join(out, "index.html"), "utf8");
  const cover = await version("art/cover.webp");
  assert.ok(landing.includes(`src="/assets/art/cover.webp?v=${cover}"`), "the cover is linked by its hash");
  for (const file of ["intro.en.vtt"]) {
    const v = await version(`video/${file}`);
    assert.ok(landing.includes(`/assets/video/${file}?v=${v}`), `${file} is linked by its hash`);
  }
});

test("HTML pages share absolute canonical and social metadata, but errors are noindex", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, "packages/alpha/package.json", JSON.stringify({
    name: "fixture-alpha", description: 'Use "alpha" & <beta> safely.',
  }));
  const result = await build({ root, source, out });
  const origin = "https://pi-extensions.mattriley.tools";
  for (const url of ["/", ...result.urls]) {
    const html = await readFile(path.join(out, url.slice(1), "index.html"), "utf8");
    const canonical = origin + url;
    assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)" \/>/g)].map((m) => m[1]), [canonical]);
    const title = /<title>(.*?)<\/title>/.exec(html)[1];
    const description = /<meta name="description" content="([^"]+)" \/>/.exec(html)[1];
    assert.ok(description.length > 0);
    assert.ok(html.includes(`<meta property="og:url" content="${canonical}" />`));
    assert.ok(html.includes(`<meta property="og:title" content="${title}" />`));
    assert.ok(html.includes(`<meta property="og:description" content="${description}" />`));
    assert.match(html, /<meta property="og:type" content="website" \/>/);
    assert.match(html, /<meta property="og:site_name" content="pi-extensions" \/>/);
    assert.match(html, /<meta name="twitter:card" content="summary" \/>/);
    assert.ok(html.includes(`<meta name="twitter:title" content="${title}" />`));
    assert.ok(html.includes(`<meta name="twitter:description" content="${description}" />`));
    assert.doesNotMatch(html, /noindex/);
  }
  const alpha = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.match(alpha, /content="Use &quot;alpha&quot; &amp; &lt;beta&gt; safely\."/);
  const notFound = await readFile(path.join(out, "404.html"), "utf8");
  assert.match(notFound, /<meta name="robots" content="noindex" \/>/);
  assert.doesNotMatch(notFound, /rel="canonical"|property="og:|name="twitter:/);
});

test("crawl artifacts cover only canonical HTML pages and consolidate Markdown copies", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, "docs/a&b.md", "# A and B\n\nA guide with an ampersand in its URL.\n");
  await build({ root, source, out });
  const expected = [
    "/", "/getting-started/", "/extensions/alpha/", "/extensions/beta/",
    "/prompts/thing/", "/skills/z-skill/", "/guides/a&b/", "/guides/guide/",
  ].map((url) => "https://pi-extensions.mattriley.tools" + url);
  const sitemap = await readFile(path.join(out, "sitemap.xml"), "utf8");
  assert.match(sitemap, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]), expected.map((url) => url.replaceAll("&", "&amp;")));
  assert.doesNotMatch(sitemap, /404|index\.md|lastmod|priority|changefreq/);
  assert.equal(await readFile(path.join(out, "robots.txt"), "utf8"),
    "User-agent: *\nAllow: /\n\nSitemap: https://pi-extensions.mattriley.tools/sitemap.xml\n");
  const headers = await readFile(path.join(out, "_headers"), "utf8");
  const blocks = headers.trim().split("\n\n");
  assert.equal(blocks.length, 7);
  for (const url of expected.slice(1)) {
    const pathname = new URL(url).pathname;
    assert.ok(blocks.includes(`${pathname}index.md\n  Link: <${url}>; rel="canonical"`), url);
  }
  assert.doesNotMatch(headers, /Disallow|noindex/);
  await build({ root, source, out });
  assert.equal(await readFile(path.join(out, "sitemap.xml"), "utf8"), sitemap, "rebuild is deterministic");
  assert.equal(await readFile(path.join(out, "_headers"), "utf8"), headers);
  await rm(path.join(source, "packages/beta"), { recursive: true });
  await build({ root, source, out });
  assert.doesNotMatch(await readFile(path.join(out, "sitemap.xml"), "utf8"), /extensions\/beta/);
  assert.doesNotMatch(await readFile(path.join(out, "_headers"), "utf8"), /extensions\/beta/);
  assert.ok(!existsSync(path.join(out, "extensions/beta/index.html")));
});

test("guide descriptions use the first prose paragraph, not headings or operational frontmatter", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, "docs/guide.md", [
    "---", "description: Not the public introduction", "---",
    "# Guide page", "", "## Overview", "",
    "```js", '"not a summary"', "```", "",
    "> A quotation, not the introduction.", "",
    'Learn **safe** [setup](../README.md) with `/plan` &amp; &#x50;i.  ',
    'Keep <em>control</em> of "changes".', "",
    "A later paragraph should not enter the description.", "",
  ].join("\n"));
  await write(source, "docs/empty.md", "# Empty guide\n\n## No prose yet\n");
  await build({ root, source, out });
  const guide = await readFile(path.join(out, "guides/guide/index.html"), "utf8");
  assert.match(guide, /<meta name="description" content="Learn safe setup with \/plan &amp; Pi\. Keep control of &quot;changes&quot;\." \/>/);
  assert.doesNotMatch(guide, /<meta[^>]+content="[^"]*(?:Not the public|not a summary|A quotation|A later)/);
  const empty = await readFile(path.join(out, "guides/empty/index.html"), "utf8");
  assert.match(empty, /<meta name="description" content="Empty guide" \/>/);
  const llms = await readFile(path.join(out, "llms.txt"), "utf8");
  assert.match(llms, /: Learn safe setup with \/plan & Pi\. Keep control of "changes"\./);
  const alpha = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.match(alpha, /name="description" content="Alpha does things\."/);
  const prompt = await readFile(path.join(out, "prompts/thing/index.html"), "utf8");
  assert.match(prompt, /name="description" content="Do the thing"/);
  const skill = await readFile(path.join(out, "skills/z-skill/index.html"), "utf8");
  assert.match(skill, /name="description" content="The z skill"/);
});

test("relative links become site pages or content repository URLs", async (t) => {
  const { root, source, out } = await fixture(t);
  const result = await build({ root, source, out });
  assert.equal(result.urls.length, 6);

  const alpha = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.match(alpha, /href="\/extensions\/beta\/"/);
  assert.match(alpha, /href="https:\/\/example\.com\/docs"/);
  assert.match(alpha, /https:\/\/github\.com\/matt-riley\/pi-extensions\/tree\/[^"]+\/packages\/alpha\/playbooks/);
  assert.doesNotMatch(alpha, /href="\.{1,2}\//);

  const guide = await readFile(path.join(out, "guides/guide/index.html"), "utf8");
  assert.match(guide, /href="\/extensions\/alpha\/"/);

  const gettingStarted = await readFile(path.join(out, "getting-started/index.html"), "utf8");
  assert.match(gettingStarted, /href="\/extensions\/alpha\/"/);
});

test("every internal link points at a generated file", async (t) => {
  const { root, source, out } = await fixture(t);
  await build({ root, source, out });
  let checked = 0;
  for (const file of await htmlFiles(out)) {
    const html = await readFile(file, "utf8");
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (!href.startsWith("/")) continue;
      checked += 1;
      // A static server ignores the query (assets carry a `?v=` content hash) and the fragment.
      const [clean] = href.split(/[?#]/);
      const relative = clean === "/" ? "index.html" : path.join(clean.slice(1), clean.endsWith("/") ? "index.html" : "");
      assert.ok(existsSync(path.join(out, relative)), `${path.relative(out, file)} links to missing ${href}`);
    }
  }
  assert.ok(checked > 20, `checked ${checked} internal links`);
});

test("frontmatter is stripped, code and tables are focusable and prompts get a heading", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, "packages/alpha/README.md", ALPHA + "\n~~~sh\npi --help\n~~~\n");
  await build({ root, source, out });
  const alpha = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.ok(alpha.includes('<pre tabindex="0"><code class="language-sh">pi --help'));
  assert.match(alpha, /<div class="table-scroll" tabindex="0" role="region" aria-label="Table">\s*<table>[\s\S]*?<\/table>\s*<\/div>/);

  const prompt = await readFile(path.join(out, "prompts/thing/index.html"), "utf8");
  assert.match(prompt, /<h1>Do the thing<\/h1>/);
  assert.doesNotMatch(prompt, /argument-hint|description:/);

  const skill = await readFile(path.join(out, "skills/z-skill/index.html"), "utf8");
  assert.doesNotMatch(skill, /description: The z skill/);
  assert.match(skill, /href="\/skills\/z-skill\/" aria-current="page"/);
});

test("section links have unique heading targets, including formatted headings", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, "packages/alpha/README.md", ALPHA + `
## Install

[Jump to install](#install).

## Find \`retry\` in [Café](../../README.md)

## Install

## Install-1
`);
  await build({ root, source, out });
  const alpha = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.match(alpha, /href="#install"/);
  assert.match(alpha, /<h2 id="install">Install<\/h2>/);
  assert.match(alpha, /<h2 id="find-retry-in-café">/);
  assert.match(alpha, /<h2 id="install-1">Install<\/h2>/);
  assert.match(alpha, /<h2 id="install-1-1">Install-1<\/h2>/);
  const ids = [...alpha.matchAll(/<h[1-6] id="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, ids.length);
});

test("homepage shows the full install steps before reload", async (t) => {
  const { root, source, out } = await fixture(t);
  await build({ root, source, out });
  const landing = await readFile(path.join(out, "index.html"), "utf8");
  assert.match(landing, /git clone https:\/\/github.com\/matt-riley\/pi-extensions/);
  assert.match(landing, /cd ~\/\.pi\/agent\/extensions\/pi-extensions &amp;&amp; npm install/);
  assert.match(landing, /<code>\/reload<\/code>/);
});

test("a package directory without a README fails the build", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, "packages/delta/package.json", JSON.stringify({ name: "fixture-delta", description: "Delta." }));
  await assert.rejects(build({ root, source, out }), /packages\/delta\/README\.md/);
});

test("an unpinned content.lock fails before any clone", async (t) => {
  const { root } = await fixture(t);
  await write(root, "content.lock", "not-a-sha\n");
  await assert.rejects(build({ root, out: path.join(root, "dist") }), /content\.lock/);
});

test("every page has a Markdown copy listed in llms.txt", async (t) => {
  const { root, source, out } = await fixture(t);
  const result = await build({ root, source, out });
  const llms = await readFile(path.join(out, "llms.txt"), "utf8");
  assert.match(llms, /^# pi-extensions\n\n> Fixture collection\.\n/);
  assert.match(llms, /^## Extensions$/m);
  for (const url of result.urls) {
    const copy = path.join(out, url.slice(1), "index.md");
    assert.ok(existsSync(copy), `${url} has a Markdown copy`);
    assert.match(await readFile(copy, "utf8"), /^# /, `${url} copy starts with a title`);
    assert.ok(llms.includes(`(https://pi-extensions.mattriley.tools${url}index.md)`), `llms.txt lists ${url}`);
  }
  assert.match(llms, /- \[fixture-alpha\]\(https:\/\/pi-extensions\.mattriley\.tools\/extensions\/alpha\/index\.md\): Alpha does things\./);
});

test("Markdown copies drop frontmatter and point links at other copies", async (t) => {
  const { root, source, out } = await fixture(t);
  await build({ root, source, out });
  const alpha = await readFile(path.join(out, "extensions/alpha/index.md"), "utf8");
  assert.match(alpha, /\[beta\]\(\/extensions\/beta\/index\.md\)/);
  assert.match(alpha, /\(https:\/\/github\.com\/matt-riley\/pi-extensions\/tree\/[^)]+\/packages\/alpha\/playbooks\)/);
  assert.match(alpha, /\(https:\/\/example\.com\/docs\)/);
  const prompt = await readFile(path.join(out, "prompts/thing/index.md"), "utf8");
  assert.equal(prompt, "# Do the thing\n\nRun it.\n");
  const skill = await readFile(path.join(out, "skills/z-skill/index.md"), "utf8");
  assert.doesNotMatch(skill, /description:/);
});

test("page titles remain unique when README.md uses # pi-extensions and llms.txt labels Getting started", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, "README.md", "# pi-extensions\n\nStart with [alpha](./packages/alpha/README.md).\n");
  const result = await build({ root, source, out });
  const titles = [];
  for (const url of ["/", ...result.urls]) {
    const html = await readFile(path.join(out, url.slice(1), "index.html"), "utf8");
    titles.push(/<title>(.*?)<\/title>/.exec(html)[1]);
  }
  assert.equal(new Set(titles).size, titles.length, "all HTML page titles are unique");
  const gettingStarted = await readFile(path.join(out, "getting-started/index.html"), "utf8");
  assert.match(gettingStarted, /<title>Getting started — pi-extensions<\/title>/);
  const llms = await readFile(path.join(out, "llms.txt"), "utf8");
  assert.match(
    llms,
    /- \[Getting started\]\(https:\/\/pi-extensions\.mattriley\.tools\/getting-started\/index\.md\): Install and run the pi-extensions collection/,
  );
});

test("landing page, 404, sidebar accessibility, and alternate markdown metadata are complete", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, ".agents/skills/no-desc/SKILL.md", "---\nname: no-desc\n---\n\n# Fallback Skill Title\n\nBody.\n");
  const result = await build({ root, source, out });

  const landing = await readFile(path.join(out, "index.html"), "utf8");
  for (const id of ["extensions", "prompts", "skills", "guides"]) {
    assert.match(landing, new RegExp(`<section[^>]* id="${id}">`));
    assert.match(landing, new RegExp(`href="#${id}"`));
  }
  assert.match(landing, /href="\/prompts\/thing\/"/);
  assert.match(landing, /href="\/skills\/z-skill\/"/);
  assert.doesNotMatch(landing, /rel="alternate" type="text\/markdown"/);

  const notFound = await readFile(path.join(out, "404.html"), "utf8");
  for (const href of ["/", "/getting-started/", "/#extensions", "/#prompts", "/#skills", "/#guides"]) {
    assert.ok(notFound.includes(`href="${href}"`), `404 links to ${href}`);
  }
  assert.doesNotMatch(notFound, /rel="alternate" type="text\/markdown"/);

  for (const file of await htmlFiles(out)) {
    const html = await readFile(file, "utf8");
    assert.match(html, /<body>\s*<a class="skip-link" href="#main-content">Skip to content<\/a>/);
    assert.match(html, /<main class="content" id="main-content">/);
    assert.match(html, /<a href="\/llms\.txt">llms\.txt<\/a>/);
  }

  for (const url of result.urls) {
    const html = await readFile(path.join(out, url.slice(1), "index.html"), "utf8");
    assert.ok(
      html.includes(`<link rel="alternate" type="text/markdown" href="https://pi-extensions.mattriley.tools${url}index.md" />`),
      `${url} advertises its markdown alternate`,
    );
    assert.match(html, /<input class="nav-toggle" type="checkbox" id="nav-toggle" \/>/);
    assert.match(html, /<label class="nav-toggle-label" for="nav-toggle">Browse the docs<\/label>/);
    assert.match(html, /<section class="nav-group nav-group-prose">/);
  }

  const noDescSkill = await readFile(path.join(out, "skills/no-desc/index.html"), "utf8");
  assert.match(noDescSkill, /<meta name="description" content="Fallback Skill Title" \/>/);
  const llms = await readFile(path.join(out, "llms.txt"), "utf8");
  assert.match(llms, /- \[no-desc\]\(https:\/\/pi-extensions\.mattriley\.tools\/skills\/no-desc\/index\.md\): Fallback Skill Title/);
});

test("relative images rewrite to raw.githubusercontent.com, directory links to pages, and unsafe schemes are blocked", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(
    source,
    "packages/alpha/README.md",
    ALPHA + [
      "",
      "![Architecture](./assets/diagram.png)",
      "See [beta dir](../beta) and [beta slash](../beta/) and [skill dir](../../.agents/skills/z-skill).",
      "Unsafe: [js](javascript:alert(1)), [vb](vbscript:msgbox(1)), [data](data:text/html,<script>).",
    ].join("\n"),
  );
  await build({ root, source, out });

  const alphaHtml = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.match(
    alphaHtml,
    /<img src="https:\/\/raw\.githubusercontent\.com\/matt-riley\/pi-extensions\/local\/packages\/alpha\/assets\/diagram\.png" alt="Architecture">/,
  );
  assert.match(alphaHtml, /<a href="\/extensions\/beta\/">beta dir<\/a>/);
  assert.match(alphaHtml, /<a href="\/extensions\/beta\/">beta slash<\/a>/);
  assert.match(alphaHtml, /<a href="\/skills\/z-skill\/">skill dir<\/a>/);
  assert.match(alphaHtml, /<a href="#">js<\/a>, <a href="#">vb<\/a>, <a href="#">data<\/a>/);
  assert.doesNotMatch(alphaHtml, /<a [^>]*href="(?:javascript|vbscript|data):/i);

  const alphaMd = await readFile(path.join(out, "extensions/alpha/index.md"), "utf8");
  assert.match(alphaMd, /\[beta dir\]\(\/extensions\/beta\/index\.md\)/);
  assert.match(alphaMd, /\[skill dir\]\(\/skills\/z-skill\/index\.md\)/);

  const model = await discover(source);
  const ctx = { pageBySource: model.pageBySource, contentDir: source, contentSha: "abc1234" };
  assert.equal(
    rewriteHref("./assets/diagram.png", "packages/alpha/README.md", { ...ctx, image: true }),
    "https://raw.githubusercontent.com/matt-riley/pi-extensions/abc1234/packages/alpha/assets/diagram.png",
  );
  assert.equal(
    rewriteHref("./assets/diagram.png", "packages/alpha/README.md", ctx),
    "https://github.com/matt-riley/pi-extensions/blob/abc1234/packages/alpha/assets/diagram.png",
  );
  assert.equal(rewriteHref("../beta#options", "packages/alpha/README.md", ctx), "/extensions/beta/#options");
  assert.equal(rewriteHref("JavaScript:alert(1)", "packages/alpha/README.md", ctx), "#");
  assert.equal(rewriteHref("vbscript:foo", "packages/alpha/README.md", ctx), "#");
  assert.equal(rewriteHref("data:image/svg+xml,<svg/>", "packages/alpha/README.md", ctx), "#");
});

test("heading slugs preserve code-span placeholders, strip inline HTML, and avoid template ID collisions", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(
    source,
    "packages/alpha/README.md",
    ALPHA + [
      "",
      "## Run `/skill-search <task>`",
      "",
      "## Hello <span>world</span>",
      "",
      "## nav-toggle",
      "",
      "## main-content",
      "",
      "## extensions",
    ].join("\n"),
  );
  await build({ root, source, out });
  const alpha = await readFile(path.join(out, "extensions/alpha/index.html"), "utf8");
  assert.match(alpha, /<h2 id="run-skill-search-task">Run <code>\/skill-search &lt;task&gt;<\/code><\/h2>/);
  assert.match(alpha, /<h2 id="hello-world">Hello <span>world<\/span><\/h2>/);
  assert.match(alpha, /<h2 id="nav-toggle-1">nav-toggle<\/h2>/);
  assert.match(alpha, /<h2 id="main-content-1">main-content<\/h2>/);
  assert.match(alpha, /<h2 id="extensions-1">extensions<\/h2>/);

  const ids = [...alpha.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "all id attributes on the page are unique");
});

test("every internal #anchor link resolves to an actual id in the target HTML", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(
    source,
    "packages/alpha/README.md",
    ALPHA + "\n## Install\n\n[Local](#install) and [Beta usage](../beta/README.md#usage).\n",
  );
  await write(source, "packages/beta/README.md", "# fixture-beta\n\n## Usage\n\nUse it.\n");
  await build({ root, source, out });

  for (const file of await htmlFiles(out)) {
    const html = await readFile(file, "utf8");
    for (const [, rawHref] of html.matchAll(/href="([^"]+)"/g)) {
      const href = rawHref.replaceAll("&amp;", "&");
      if (!href.includes("#")) continue;
      if (!href.startsWith("/") && !href.startsWith("#")) continue;
      const [clean, fragment] = href.split("#");
      if (!fragment) continue;
      const targetFile = clean === ""
        ? file
        : path.join(out, clean === "/" ? "index.html" : path.join(clean.slice(1), clean.endsWith("/") ? "index.html" : ""));
      const targetHtml = await readFile(targetFile, "utf8");
      const targetIds = new Set([...targetHtml.matchAll(/ id="([^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&")));
      assert.ok(targetIds.has(fragment), `${path.relative(out, file)} link ${href} targets missing #${fragment}`);
    }
  }
});

test("guideDescription decodes &#39; and caps paragraphs exceeding 160 characters", async (t) => {
  const { root, source, out } = await fixture(t);
  const firstSentence = "First concise sentence about extensions.";
  const longSecond = "Second sentence pushes the paragraph well beyond the one hundred and sixty character meta description budget to force sentence selection.";
  await write(source, "docs/sentence.md", `# Sentence guide\n\nIt&#39;s great. ${firstSentence} ${longSecond}\n`);

  const unbroken = Array.from({ length: 30 }, (_, i) => `word${i}`).join(" ");
  await write(source, "docs/truncated.md", `# Truncated guide\n\n${unbroken}\n`);

  await build({ root, source, out });

  const sentenceHtml = await readFile(path.join(out, "guides/sentence/index.html"), "utf8");
  assert.match(sentenceHtml, /<meta name="description" content="It's great\." \/>/);

  const truncatedHtml = await readFile(path.join(out, "guides/truncated/index.html"), "utf8");
  const desc = /<meta name="description" content="([^"]+)" \/>/.exec(truncatedHtml)[1];
  assert.ok(desc.length <= 160, `expected <= 160 chars, got ${desc.length}`);
  assert.match(desc, /^word0 .*word\d+…$/);
});

test("footer renders commit links when SHAs are not local", async (t) => {
  const { source } = await fixture(t);
  const model = await discover(source);
  const buildInfo = {
    contentSha: "0123456789abcdef0123456789abcdef01234567",
    siteSha: "fedcba9876543210fedcba9876543210fedcba98",
  };
  const pageHtml = renderPage({
    model,
    current: "/getting-started/",
    title: "Getting started",
    description: "Desc",
    content: "<p>Hello</p>",
    build: buildInfo,
  });
  const landingHtml = renderLanding({ model, build: buildInfo });
  for (const html of [pageHtml, landingHtml]) {
    assert.match(
      html,
      /<a href="https:\/\/github\.com\/matt-riley\/pi-extensions\/commit\/0123456789abcdef0123456789abcdef01234567">pi-extensions@0123456<\/a>/,
    );
    assert.match(
      html,
      /<a href="https:\/\/github\.com\/matt-riley\/pi-extensions-site\/commit\/fedcba9876543210fedcba9876543210fedcba98">site@fedcba9<\/a>/,
    );
  }
});

test("discover and build report clear errors for invalid inputs and clean up failed clones", async (t) => {
  const missingOut = await fixture(t);
  await assert.rejects(build({ source: missingOut.source }), /output directory/);

  const missingH1 = await fixture(t);
  await write(missingH1.source, "docs/guide.md", "No H1 heading here.\n");
  await assert.rejects(discover(missingH1.source), /docs\/guide\.md: missing an H1 title/);

  const missingReadmeH1 = await fixture(t);
  await write(missingReadmeH1.source, "README.md", "Plain intro without H1.\n");
  await assert.rejects(discover(missingReadmeH1.source), /README\.md: missing an H1 title/);

  const missingPkgMeta = await fixture(t);
  await write(missingPkgMeta.source, "packages/alpha/package.json", JSON.stringify({ name: "fixture-alpha", description: "  " }));
  await assert.rejects(discover(missingPkgMeta.source), /packages\/alpha\/package\.json: missing name or description/);

  const missingPkgName = await fixture(t);
  await write(missingPkgName.source, "packages/alpha/package.json", JSON.stringify({ description: "Valid" }));
  await assert.rejects(discover(missingPkgName.source), /packages\/alpha\/package\.json: missing name or description/);

  const missingPromptDesc = await fixture(t);
  await write(missingPromptDesc.source, "prompts/thing.md", "---\nargument-hint: \"[x]\"\n---\nRun it.\n");
  await assert.rejects(discover(missingPromptDesc.source), /prompts\/thing\.md: missing a frontmatter description/);

  const duplicateUrl = await fixture(t);
  await write(duplicateUrl.source, ".agents/skills/other-skill/SKILL.md", "---\nname: z-skill\ndescription: Duplicate\n---\n\n# Dup\n");
  await assert.rejects(discover(duplicateUrl.source), /Duplicate page URL \/skills\/z-skill\//);

  const failedClone = await fixture(t);
  await write(failedClone.root, "content.lock", `${"0".repeat(40)}\n`);
  const bin = path.join(failedClone.root, "bin");
  const recorded = path.join(failedClone.root, "failed-clone-path");
  await write(bin, "git", [
    "#!/usr/bin/env node",
    'const { writeFileSync } = require("node:fs");',
    "const args = process.argv.slice(2);",
    'if (args.includes("fetch")) {',
    `  writeFileSync(${JSON.stringify(recorded)}, args[args.indexOf("-C") + 1]);`,
    '  process.stderr.write("fixture clone fetch failure");',
    "  process.exit(1);",
    "}",
  ].join("\n"));
  await chmod(path.join(bin, "git"), 0o755);
  const oldPath = process.env.PATH;
  try {
    process.env.PATH = `${bin}${path.delimiter}${oldPath ?? ""}`;
    await assert.rejects(build({ root: failedClone.root, out: failedClone.out }), /fixture clone fetch failure/);
  } finally {
    if (oldPath === undefined) delete process.env.PATH;
    else process.env.PATH = oldPath;
  }
  const ownedClone = await readFile(recorded, "utf8");
  assert.ok(path.basename(ownedClone).startsWith("pi-extensions-content-"));
  assert.equal(existsSync(ownedClone), false, "failed cloneContent removes its own temp directory");
});

test("a shared short embeds on both pages and warns on both source changes", async (t) => {
  const { root, source, out } = await fixture(t);
  const run = promisify(execFile);
  const git = (...args) => run("git", ["-C", source, ...args]);
  const commit = async (message) => {
    await git("add", ".");
    await git("-c", "commit.gpgsign=false", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
      "commit", "--quiet", "-m", message);
  };
  await git("init", "--quiet");
  await commit("Record the shared video");
  const prompt = "prompts/thing.md";
  const skill = ".agents/skills/z-skill";
  const { stdout } = await git("rev-parse", "HEAD", "HEAD:" + prompt, "HEAD:" + skill);
  const [contentSha, promptBlob, skillTree] = stdout.trim().split("\n");
  const captions = "video/captions/prompts/thing.en.vtt";
  await write(root, captions, "WEBVTT\n\n00:00.000 --> 00:02.000\nDo the thing.\n");
  const manifest = {
    origin: "https://pi-extensions-media.mattriley.tools",
    videos: {
      "/prompts/thing/": {
        webm: { key: "videos/prompts/thing/0123456789.webm", bytes: 100 },
        mp4: { key: "videos/prompts/thing/abcdef0123.mp4", bytes: 120 },
        poster: { key: "videos/prompts/thing/9876543210.jpg", bytes: 30 },
        captions, seconds: 3,
        recorded: { content_sha: contentSha, sources: { [prompt]: promptBlob, [skill]: skillTree } },
      },
      "/skills/z-skill/": { shared_from: "/prompts/thing/" },
    },
  };
  await write(root, "video/manifest.json", JSON.stringify(manifest));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  t.onTestFinished(() => warn.mockRestore());
  await build({ root, source, out });
  assert.deepEqual(warn.mock.calls, []);
  const files = ["prompts/thing/index.html", "skills/z-skill/index.html"];
  const players = await Promise.all(files.map(async (file) => (
    (await readFile(path.join(out, file), "utf8")).match(/<video\b[\s\S]*?<\/video>/)?.[0]
  )));
  assert.match(players[0], /videos\/prompts\/thing\/abcdef0123\.mp4/);
  assert.match(players[0], /\/assets\/video\/prompts\/thing\.en\.vtt\?v=/);
  assert.equal(players[1], players[0]);

  await write(source, skill + "/example.md", "A new skill example.\n");
  await commit("Change the skill directory");
  await build({ root, source, out });
  assert.deepEqual(warn.mock.calls, Object.keys(manifest.videos).map((url) => [
    "stale video: " + url + " (" + skill + " changed since " + skillTree.slice(0, 7) + ")",
  ]));
  warn.mockClear();

  await write(source, prompt, "---\ndescription: Do the revised thing\n---\nRun the new example.\n");
  await commit("Change the prompt");
  await build({ root, source, out });
  assert.equal(warn.mock.calls.filter(([message]) => message.includes(prompt + " changed since")).length, 2);
  assert.match(await readFile(path.join(out, files[1]), "utf8"), /<video\b/);

  const owner = manifest.videos["/prompts/thing/"];
  const current = (await git("rev-parse", "HEAD", "HEAD:" + prompt, "HEAD:" + skill)).stdout.trim().split("\n");
  owner.verified = { content_sha: current[0], sources: { [prompt]: current[1], [skill]: current[2] } };
  await write(root, "video/manifest.json", JSON.stringify(manifest));
  warn.mockClear();
  await build({ root, source, out });
  assert.deepEqual(warn.mock.calls, []);

  await write(source, skill + "/example.md", "An updated skill example.\n");
  await commit("Change the verified skill");
  await build({ root, source, out });
  assert.deepEqual(warn.mock.calls, Object.keys(manifest.videos).map((url) => [
    `stale video: ${url} (${skill} changed since ${current[2].slice(0, 7)})`,
  ]));

  delete owner.verified.sources[skill];
  await write(root, "video/manifest.json", JSON.stringify(manifest));
  await assert.rejects(build({ root, source, out }), /verified.sources must cover the recorded page sources/);


  delete manifest.videos["/prompts/thing/"];
  await write(root, "video/manifest.json", JSON.stringify(manifest));
  await assert.rejects(build({ root, source, out }), /shared_from must reference a canonical prompt video/);
});

test("the cover, workflow and local search use published catalogue entries", async (t) => {
  const { root, source, out } = await fixture(t);
  await write(source, "prompts/ship.md", "---\ndescription: Ship changes\n---\nShip.\n");
  await build({ root, source, out });
  const dom = new JSDOM(await readFile(path.join(out, "index.html"), "utf8"), {
    url: "https://example.test/", runScripts: "outside-only",
  });
  t.onTestFinished(() => dom.window.close());
  const { document, Event } = dom.window;
  const select = (selector) => document.querySelector(selector);
  assert.equal(select("h1").textContent.trim(), "pi-extensions");
  assert.equal(select(".lead-story").hash, "#intro");
  assert.deepEqual([...document.querySelectorAll(".workflow a")].map(a => a.pathname), ["/prompts/ship/"]);
  assert.match(select(".paste-up img").src, /xerox\.webp\?v=[a-f0-9]{10}$/);
  assert.match(select("script").src, /search\.js\?v=[a-f0-9]{10}$/);
  dom.window.eval(await readFile(path.join(out, "assets/search.js"), "utf8"));
  const input = select("dialog input");
  for (const [query, url] of [["DOES alpha", "/extensions/alpha/"], ["/ship", "/prompts/ship/"], ["unknown", undefined]]) {
    input.value = query;
    input.dispatchEvent(new Event("input"));
    assert.equal(select(".matches a")?.pathname, url);
  }
  const doc = new JSDOM(await readFile(path.join(out, "extensions/alpha/index.html"), "utf8"));
  assert.equal(doc.window.document.querySelectorAll("details[open]").length, 1);
  assert.ok(doc.window.document.querySelector('details[open] [aria-current="page"]'));
  doc.window.close();
});

test("the intro expands on play, respects the chosen size through pauses and resets on end", async (t) => {
  const { root, source, out } = await fixture(t);
  await build({ root, source, out });
  const dom = new JSDOM(await readFile(path.join(out, "index.html"), "utf8"), { runScripts: "outside-only" });
  t.onTestFinished(() => dom.window.close());
  const { document, Event } = dom.window;
  const player = document.querySelector("#intro video");
  player.scrollIntoView = vi.fn();
  dom.window.eval(await readFile(path.join(out, "assets/search.js"), "utf8"));
  const toggle = document.querySelector(".player-size");
  const wide = () => player.closest(".workflow").classList.contains("wide");
  assert.ok(toggle.hidden && !wide());
  player.dispatchEvent(new Event("play"));
  player.dispatchEvent(new Event("pause"));
  assert.ok(!toggle.hidden && wide());
  toggle.click();
  player.dispatchEvent(new Event("play"));
  assert.ok(!wide());
  toggle.click();
  assert.ok(wide());
  player.dispatchEvent(new Event("ended"));
  assert.ok(toggle.hidden && !wide());
});

test("the build rejects reversed or out-of-range intro chapter links", async (t) => {
  const { root, source, out } = await fixture(t);
  const manifest = JSON.parse(await readFile(path.join(root, "video/manifest.json"), "utf8"));
  const intro = manifest.videos["/"];
  for (const start of [1, intro.seconds]) {
    intro.chapters = [{ label: "/plan", start: 2 }, { label: "/workflow", start }];
    await write(root, "video/manifest.json", JSON.stringify(manifest));
    await assert.rejects(build({ root, source, out }), /ordered intro chapters/);
  }
});

test("the settings schema is published byte-for-byte at /schemas/settings.schema.json", async (t) => {
  const f = await fixture(t);
  const schema = Buffer.from(JSON.stringify({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://pi-extensions.mattriley.tools/schemas/settings.schema.json",
    title: "pi-extensions settings",
    type: "object",
  }, null, 2) + "\n");
  await write(f.source, "schemas/settings.schema.json", schema);
  await build({ source: f.source, root: f.root, out: f.out });
  const published = await readFile(path.join(f.out, "schemas/settings.schema.json"));
  assert.deepEqual(published, schema);
  const parsed = JSON.parse(published.toString("utf8"));
  assert.equal(parsed.$id, "https://pi-extensions.mattriley.tools/schemas/settings.schema.json");
});

test("a missing or invalid settings schema fails before changing existing build output", async (t) => {
  const f = await fixture(t);
  await write(f.source, "schemas/settings.schema.json", JSON.stringify({
    $id: "https://pi-extensions.mattriley.tools/schemas/settings.schema.json",
  }));
  await build({ source: f.source, root: f.root, out: f.out });
  await rm(path.join(f.source, "schemas/settings.schema.json"));
  const marker = path.join(f.out, "index.html");
  const before = await readFile(marker);
  await assert.rejects(build({ source: f.source, root: f.root, out: f.out }), /schemas\/settings\.schema\.json/);
  assert.deepEqual(await readFile(marker), before);

  await write(f.source, "schemas/settings.schema.json", "{not json");
  await assert.rejects(build({ source: f.source, root: f.root, out: f.out }), /schemas\/settings\.schema\.json/);
  assert.deepEqual(await readFile(marker), before);

  await write(f.source, "schemas/settings.schema.json", JSON.stringify({ $id: "https://example.com/other.json" }));
  await assert.rejects(build({ source: f.source, root: f.root, out: f.out }), /\$id/);
  assert.deepEqual(await readFile(marker), before);
});

test("copies schemas/goals.schema.json byte-for-byte when present and validates its $id", async (t) => {
  const f = await fixture(t);
  const raw = JSON.stringify({
    $id: "https://pi-extensions.mattriley.tools/schemas/goals.schema.json",
    title: "pi-extensions project goals",
  }) + "\n";
  await write(f.source, "schemas/goals.schema.json", raw);
  await build({ source: f.source, root: f.root, out: f.out });
  const copied = await readFile(path.join(f.out, "schemas/goals.schema.json"), "utf8");
  assert.equal(copied, raw);
});

test("fails the build if schemas/goals.schema.json is invalid JSON or has a wrong $id", async (t) => {
  const f = await fixture(t);
  await write(f.source, "schemas/goals.schema.json", "{not-json");
  await assert.rejects(build({ source: f.source, root: f.root, out: f.out }), /not valid JSON/);

  await write(f.source, "schemas/goals.schema.json", JSON.stringify({ $id: "https://example.com/wrong.json" }));
  await assert.rejects(build({ source: f.source, root: f.root, out: f.out }), /\$id must be/);
});

test("allows builds before schemas/goals.schema.json lands in the pinned content commit", async (t) => {
  const f = await fixture(t);
  await build({ source: f.source, root: f.root, out: f.out });
  await assert.rejects(readFile(path.join(f.out, "schemas/goals.schema.json"), "utf8"));
});
