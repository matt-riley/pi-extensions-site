#!/usr/bin/env node
// Generate the pi-extensions documentation site into dist/ from a checkout of
// the content repository, pinned by content.lock.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { appendFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lexer, Marked, Parser, Renderer, TextRenderer } from "marked";
import { firstHeading, parseFrontmatter, stripFrontmatter } from "./site/frontmatter.mjs";
import { checkLlmsCoverage, markdownOut, renderLlmsTxt, renderMarkdownCopy } from "./site/llms.mjs";
import {
  CONTENT_REPO,
  SITE_URL,
  escapeHtml,
  renderLanding,
  renderNotFound,
  renderPage,
} from "./site/template.mjs";
import { ROBOTS_TXT, renderMarkdownHeaders, renderSitemap } from "./site/seo.mjs";
import { captionAsset, readVideoManifest, validateVideoManifest, videoEntry, videoSourcePath, videoUsesSourceIds } from "./site/videos.mjs";

const CONTENT_URL = `https://github.com/${CONTENT_REPO}.git`;
const SITE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const COMMIT = /^[0-9a-f]{40}$/;

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function commitOf(dir) {
  try {
    return git(["-C", dir, "rev-parse", "HEAD"]).trim();
  } catch {
    return null;
  }
}

async function cloneContent(root) {
  const lock = (await readFile(path.join(root, "content.lock"), "utf8")).trim();
  if (!COMMIT.test(lock)) {
    throw new Error(`content.lock must hold one 40-character commit SHA, found ${JSON.stringify(lock)}`);
  }
  const dir = await mkdtemp(path.join(tmpdir(), "pi-extensions-content-"));
  try {
    git(["init", "--quiet", dir]);
    git(["-C", dir, "remote", "add", "origin", CONTENT_URL]);
    git(["-C", dir, "fetch", "--quiet", "--depth", "1", "origin", lock]);
    git(["-C", dir, "checkout", "--quiet", "--detach", "FETCH_HEAD"]);
    return { dir, sha: lock };
  } catch (err) {
    await rm(dir, { recursive: true, force: true });
    throw err;
  }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

async function list(dir, keep) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter(keep)
    .map((entry) => entry.name)
    .sort();
}

const listDirectories = (dir) => list(dir, (entry) => entry.isDirectory());
const listMarkdown = (dir) => list(dir, (entry) => entry.isFile() && entry.name.endsWith(".md"));
const isText = (value) => typeof value === "string" && value.trim() !== "";

// Every page's output file is derived from its URL: /a/b/ -> a/b/index.html.
const makePage = (source, url, fields) => ({ source, url, out: `${url.slice(1)}index.html`, ...fields });

// Use existing prose for search snippets; code blocks, lists and quotations are not summaries.
function guideDescription(markdown, fallback) {
  const paragraph = lexer(stripFrontmatter(markdown)).find((token) => token.type === "paragraph");
  if (!paragraph) return fallback;
  const renderer = new TextRenderer();
  renderer.html = () => "";
  renderer.br = () => " ";
  const text = Parser.parseInline(paragraph.tokens, { renderer });
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };
  const clean = text.replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name) => entities[name])
    .replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  if (clean.length <= 160) return clean;
  const sentenceEnd = clean.indexOf(". ");
  if (sentenceEnd !== -1 && sentenceEnd + 1 <= 160) return clean.slice(0, sentenceEnd + 1);
  const space = clean.slice(0, 160).lastIndexOf(" ");
  return `${space > 0 ? clean.slice(0, space) : clean.slice(0, 159)}…`;
}

export async function discover(contentDir) {
  const manifest = await readJson(path.join(contentDir, "package.json"));
  const read = (source) => readFile(path.join(contentDir, source), "utf8");
  const headingOrThrow = async (source) => {
    const title = firstHeading(await read(source));
    if (!title) throw new Error(`${source}: missing an H1 title`);
    return title;
  };

  const readmeTitle = await headingOrThrow("README.md");
  const gettingStarted = makePage("README.md", "/getting-started/", {
    label: "Getting started",
    title: readmeTitle === "pi-extensions" ? "Getting started" : readmeTitle,
    description: "Install and run the pi-extensions collection",
  });

  const directoryUrls = [];
  const extensions = [];
  for (const dir of await listDirectories(path.join(contentDir, "packages"))) {
    const source = `packages/${dir}/README.md`;
    if (!existsSync(path.join(contentDir, source))) {
      throw new Error(`${source}: every packages/ directory needs a README.md`);
    }
    const meta = await readJson(path.join(contentDir, `packages/${dir}/package.json`));
    if (!isText(meta.name) || !isText(meta.description)) {
      throw new Error(`packages/${dir}/package.json: missing name or description`);
    }
    const url = `/extensions/${dir}/`;
    directoryUrls.push([`packages/${dir}`, url]);
    extensions.push(
      makePage(source, url, {
        label: meta.name,
        title: await headingOrThrow(source),
        description: meta.description,
      }),
    );
  }

  const prompts = [];
  for (const file of await listMarkdown(path.join(contentDir, "prompts"))) {
    const source = `prompts/${file}`;
    const { description } = parseFrontmatter(await read(source));
    if (!description) throw new Error(`${source}: missing a frontmatter description`);
    const slug = file.replace(/\.md$/, "");
    prompts.push(
      makePage(source, `/prompts/${slug}/`, { label: `/${slug}`, title: description, description }),
    );
  }

  const skills = [];
  for (const dir of await listDirectories(path.join(contentDir, ".agents/skills"))) {
    const source = `.agents/skills/${dir}/SKILL.md`;
    if (!existsSync(path.join(contentDir, source))) continue;
    const { name, description } = parseFrontmatter(await read(source));
    const label = name || dir;
    const title = await headingOrThrow(source);
    const url = `/skills/${label}/`;
    directoryUrls.push([`.agents/skills/${dir}`, url]);
    skills.push(
      makePage(source, url, {
        label,
        title,
        description: description || title,
      }),
    );
  }

  const guides = [];
  for (const file of await listMarkdown(path.join(contentDir, "docs"))) {
    const source = `docs/${file}`;
    const title = await headingOrThrow(source);
    const slug = file.replace(/\.md$/, "");
    guides.push(makePage(source, `/guides/${slug}/`, {
      label: title, title, description: guideDescription(await read(source), title),
    }));
  }

  // Taken before sorting so pages are built in directory order.
  const pages = [gettingStarted, ...extensions, ...prompts, ...skills, ...guides];
  const seenUrls = new Map();
  for (const page of pages) {
    const existing = seenUrls.get(page.url);
    if (existing) {
      throw new Error(`Duplicate page URL ${page.url}: ${existing.source} and ${page.source}`);
    }
    seenUrls.set(page.url, page);
  }
  const pageBySource = new Map(pages.map((page) => [page.source, page.url]));
  for (const [sourceDir, url] of directoryUrls) pageBySource.set(sourceDir, url);

  const byLabel = (left, right) => left.label.localeCompare(right.label);
  return {
    description: typeof manifest.description === "string" ? manifest.description : "",
    gettingStarted,
    extensions: extensions.sort(byLabel),
    prompts: prompts.sort(byLabel),
    skills: skills.sort(byLabel),
    guides: guides.sort(byLabel),
    pages,
    pageBySource,
  };
}

export function rewriteHref(href, from, { pageBySource, contentDir, contentSha, image = false }) {
  const value = String(href ?? "").trim();
  if (/^(javascript|vbscript|data):/i.test(value.replace(/[\u0000-\u001f\u007f]+/g, ""))) return "#";
  // Empty, fragment-only, root-relative, protocol-relative and absolute URLs stay as written.
  if (value === "" || /^([#/]|[a-z][a-z0-9+.-]*:)/i.test(value)) return value;
  const hash = value.indexOf("#");
  const anchor = hash === -1 ? "" : value.slice(hash);
  const target = (hash === -1 ? value : value.slice(0, hash)).split("?")[0];
  if (target === "") return value;
  const resolved = path.posix.normalize(
    path.posix.join(path.posix.dirname(from), target.replace(/\/+$/, "")),
  );
  if (!image) {
    const page = pageBySource.get(resolved);
    if (page) return `${page}${anchor}`;
  }
  if (resolved.startsWith("..")) return value;
  const absolute = path.join(contentDir, resolved);
  const kind = existsSync(absolute) && statSync(absolute).isDirectory() ? "tree" : "blob";
  if (image && kind === "blob") {
    return `https://raw.githubusercontent.com/${CONTENT_REPO}/${contentSha}/${resolved}${anchor}`;
  }
  return `https://github.com/${CONTENT_REPO}/${kind}/${contentSha}/${resolved}${anchor}`;
}

function renderMarkdown(markdown, rewrite, title) {
  const titleAttribute = (token) => (token.title ? ` title="${escapeHtml(token.title)}"` : "");
  const headingIds = new Set(["nav-toggle", "main-content", "extensions", "prompts", "skills", "guides"]);
  const headingTextRenderer = new TextRenderer();
  headingTextRenderer.html = () => "";
  const marked = new Marked({
    renderer: {
      heading(token) {
        const text = Parser.parseInline(token.tokens, { renderer: headingTextRenderer });
        const base = text.toLowerCase()
          .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, "")
          .replaceAll(" ", "-") || "section";
        let id = base;
        for (let suffix = 1; headingIds.has(id); suffix += 1) id = `${base}-${suffix}`;
        headingIds.add(id);
        return `<h${token.depth} id="${escapeHtml(id)}">${this.parser.parseInline(token.tokens)}</h${token.depth}>\n`;
      },
      link(token) {
        const label = this.parser.parseInline(token.tokens);
        return `<a href="${escapeHtml(rewrite(token.href))}"${titleAttribute(token)}>${label}</a>`;
      },
      image(token) {
        return `<img src="${escapeHtml(rewrite(token.href, { image: true }))}" alt="${escapeHtml(token.text)}"${titleAttribute(token)}>`;
      },
      code(token) {
        // Keyboard users need a focus target to scroll long lines.
        return Renderer.prototype.code.call(this, token).replace("<pre>", '<pre tabindex="0">');
      },
      table(token) {
        return `<div class="table-scroll" tabindex="0" role="region" aria-label="Table">\n${Renderer.prototype.table.call(this, token)}</div>\n`;
      },
    },
  });
  const body = stripFrontmatter(markdown);
  const html = marked.parse(body).trimEnd();
  return /^#\s+/.test(body.trimStart()) ? html : `<h1>${escapeHtml(title)}</h1>\n${html}`;
}

const SETTINGS_SCHEMA = "schemas/settings.schema.json";
const SETTINGS_SCHEMA_ID = "https://pi-extensions.mattriley.tools/schemas/settings.schema.json";
const GOALS_SCHEMA = "schemas/goals.schema.json";
const GOALS_SCHEMA_ID = "https://pi-extensions.mattriley.tools/schemas/goals.schema.json";

async function readPublishedSchema(contentDir, relPath, expectedId, { optional = false } = {}) {
  const file = path.join(contentDir, relPath);
  let data;
  try {
    data = await readFile(file);
  } catch (error) {
    if (optional && error.code === "ENOENT") return null;
    throw new Error(`${relPath}: ${error.code === "ENOENT" ? "missing from the pinned content" : error.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(data.toString("utf8"));
  } catch {
    throw new Error(`${relPath}: not valid JSON`);
  }
  if (!parsed || parsed.$id !== expectedId) {
    throw new Error(`${relPath}: $id must be ${expectedId}`);
  }
  return data;
}

export async function build({ source, root = SITE_ROOT, out, summaryFile, introPreview } = {}) {
  if (!out) throw new Error("build needs an output directory");
  const content = source
    ? { dir: path.resolve(source), sha: commitOf(path.resolve(source)) ?? "local" }
    : await cloneContent(root);
  try {
    const model = await discover(content.dir);
    const settingsSchema = await readPublishedSchema(content.dir, SETTINGS_SCHEMA, SETTINGS_SCHEMA_ID);
    const goalsSchema = await readPublishedSchema(content.dir, GOALS_SCHEMA, GOALS_SCHEMA_ID, { optional: true });
    const videos = await readVideoManifest(root);
    await validateVideoManifest(videos, ["/", ...model.pages.map((page) => page.url)], { root });
    const pagesByUrl = new Map(model.pages.map((page) => [page.url, page]));
    const staleVideos = [];
    for (const [url, raw] of Object.entries(videos.videos)) {
      if (url === "/") continue;
      const entry = videoEntry(videos, url);
      const page = pagesByUrl.get(url);
      const hasSourceIds = videoUsesSourceIds(url);
      if (!hasSourceIds && !url.startsWith("/extensions/")) continue;
      const baseline = entry.verified ?? entry.recorded;
      const sourceIds = hasSourceIds ? baseline.sources : { [videoSourcePath(page)]: baseline.package_tree };
      if (hasSourceIds) {
        const source = videoSourcePath(page);
        const owner = raw.shared_from && videoSourcePath(pagesByUrl.get(raw.shared_from));
        if (!Object.hasOwn(sourceIds, source) || (owner && !Object.hasOwn(sourceIds, owner))) {
          throw new Error(`${url}: missing video provenance for a page source`);
        }
      }
      if (content.sha === "local") continue;
      for (const [source, expectedId] of Object.entries(sourceIds)) {
        let currentId;
        try {
          currentId = git(["-C", content.dir, "rev-parse", "--verify", `${content.sha}:${source}`]).trim();
        } catch {
          // An explicit source checkout can contain content that is not committed yet.
          if (!hasSourceIds) continue;
        }
        if (currentId !== expectedId) {
          const since = expectedId.slice(0, 7);
          console.warn(`stale video: ${url} (${source} changed since ${since})`);
          staleVideos.push({ url, source, since });
        }
      }
    }
    if (summaryFile && staleVideos.length) {
      const warnings = staleVideos.map(({ url, source, since }) =>
        `- <a href="${escapeHtml(SITE_URL + encodeURI(url))}">${escapeHtml(url)}</a>, ` +
        `<code>${escapeHtml(source)}</code> changed since <code>${since}</code>.`);
      try {
        await appendFile(summaryFile, `\n## Stale demo warnings\n\n${warnings.join("\n")}\n`);
      } catch (error) {
        console.warn(`Could not write stale demo warnings to the GitHub Actions summary: ${error.message}`);
      }
    }
    // Assets copied into dist/assets/, read up front so every page links them by content hash.
    const [tokens, style, cover, xerox, search] = await Promise.all(
      ["tokens.css", "style.css", "art/cover.webp", "art/xerox.webp", "search.js"].map((file) => readFile(new URL(`./site/${file}`, import.meta.url))),
    );
    const assets = new Map([
      ["style.css", Buffer.concat([tokens, style])],
      ["art/cover.webp", cover],
      ["art/xerox.webp", xerox],
      ["search.js", search],
    ]);
    for (const entry of Object.values(videos.videos)) {
      if (entry.shared_from) continue;
      const captions = await readFile(path.join(root, entry.captions));
      if (!/^WEBVTT(?:\r?\n|$)/.test(captions.toString("utf8"))) {
        throw new Error(`${entry.captions}: captions must start with WEBVTT`);
      }
      assets.set(captionAsset(entry), captions);
    }
    let intro = videos.videos["/"];
    if (introPreview) {
      assets.set("video/feature.mp4", introPreview.movie);
      assets.set("video/feature.jpg", introPreview.poster);
      assets.set("video/feature.en.vtt", introPreview.captions);
      intro = {
        captions: "video/captions/feature.en.vtt",
        mp4: { key: "video/feature.mp4" },
        poster: { key: "video/feature.jpg" },
        chapters: introPreview.chapters,
      };
    }
    const hash = (data) => createHash("sha256").update(data).digest("hex").slice(0, 10);
    const built = {
      contentSha: content.sha,
      siteSha: commitOf(root) ?? process.env.GITHUB_SHA ?? "local",
      assets: Object.fromEntries([...assets].map(([file, data]) => [file, hash(data)])),
    };
    await rm(out, { recursive: true, force: true });
    const write = async (file, data) => {
      await mkdir(path.dirname(path.join(out, file)), { recursive: true });
      await writeFile(path.join(out, file), data);
    };
    const pageUrls = new Set(model.pages.map((page) => page.url));
    const markdownCopies = new Set();
    for (const page of model.pages) {
      const markdown = await readFile(path.join(content.dir, page.source), "utf8");
      const rewrite = (href, options) =>
        rewriteHref(href, page.source, {
          pageBySource: model.pageBySource,
          contentDir: content.dir,
          contentSha: content.sha,
          ...options,
        });
      await write(
        page.out,
        renderPage({
          model,
          current: page.url,
          title: page.title,
          description: page.description || page.title,
          content: renderMarkdown(markdown, rewrite, page.title),
          build: built,
          video: videoEntry(videos, page.url),
          mediaOrigin: videos.origin,
        }),
      );
      await write(markdownOut(page.url), renderMarkdownCopy(markdown, page.title, rewrite, pageUrls));
      markdownCopies.add(markdownOut(page.url));
    }
    const llmsTxt = renderLlmsTxt(model);
    checkLlmsCoverage(model, llmsTxt, markdownCopies);
    await write("llms.txt", llmsTxt);
    await write("sitemap.xml", renderSitemap(model));
    await write("robots.txt", ROBOTS_TXT);
    await write("_headers", renderMarkdownHeaders(model));
    await write("index.html", renderLanding({ model, build: built, video: intro, mediaOrigin: introPreview ? null : videos.origin }));
    await write("404.html", renderNotFound({ model, build: built }));
    // Video encodes and posters live on R2.
    for (const [file, data] of assets) await write(`assets/${file}`, data);
    await write(SETTINGS_SCHEMA, settingsSchema);
    if (goalsSchema) await write(GOALS_SCHEMA, goalsSchema);
    return { ...built, urls: model.pages.map((page) => page.url) };
  } finally {
    if (!source) await rm(content.dir, { recursive: true, force: true });
  }
}

function cliSource(args) {
  const index = args.indexOf("--source");
  if (index === -1) return process.env.PI_EXTENSIONS_SOURCE;
  const value = args[index + 1];
  if (!value) throw new Error("--source needs a path to a pi-extensions checkout");
  return value;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await build({
    source: cliSource(process.argv.slice(2)),
    summaryFile: process.env.GITHUB_STEP_SUMMARY,
    out: path.join(SITE_ROOT, "dist"),
  });
  const short = (sha) => sha.slice(0, 7);
  console.log(
    `Wrote ${result.urls.length} pages to dist from pi-extensions@${short(result.contentSha)} ` +
      `(site@${short(result.siteSha)})`,
  );
}
