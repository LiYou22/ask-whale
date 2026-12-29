import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auth, gh, profileSha } from "./github.mjs";
import { parseProfile, profileNotes } from "./parse-profile.mjs";
import { loadConfig } from "./config.mjs";
import { extractSymbols } from "./symbols.mjs";

const config = await loadConfig();
const USER = config.github;
// The profile repo (<user>/<user>) is a README, not a project.
const SKIP = new Set([USER, ...config.skipRepos]);
const MAX_README_CHARS = 6000;
const MAX_FILE_BYTES = 200_000;
const MAX_FILES_PER_REPO = 1500;
const MAX_SYMBOLS_PER_REPO = 5000;
const UNREADABLE = /\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|tar|pt|pth|ckpt|safetensors|bin|npy|npz|pkl|h5|onnx|woff2?|ttf|mp4|mov)$/i;
const NOISE = /(^|\/)(node_modules|\.git|dist|build|__pycache__|\.venv)\/|(^|\/)(package-lock\.json|pnpm-lock\.yaml|uv\.lock|yarn\.lock)$/;

// One tarball per repo instead of a request per file. Only files already in
// the index are read, so the same size, type and noise filters apply.
async function symbolsFor(repo, sha, files) {
  const res = await fetch(`https://api.github.com/repos/${USER}/${repo}/tarball/${sha}`, {
    headers: { "user-agent": "ask-whale-build", ...auth },
  });
  if (!res.ok) throw new Error(`${repo} tarball: HTTP ${res.status}`);
  const dir = await mkdtemp(join(tmpdir(), "ask-whale-"));
  execFileSync("tar", ["-xzf", "-", "-C", dir], { input: Buffer.from(await res.arrayBuffer()) });
  const [top] = await readdir(dir);

  const symbols = [];
  for (const [i, f] of files.entries()) {
    // Files marked export-ignore in .gitattributes aren't in the tarball.
    const text = await readFile(join(dir, top, f.path), "utf8").catch(() => "");
    for (const [line, name, signature] of extractSymbols(f.path, text)) symbols.push([i, line, name, signature]);
  }
  await rm(dir, { recursive: true, force: true });
  if (symbols.length > MAX_SYMBOLS_PER_REPO) console.warn(`${repo}: ${symbols.length} symbols, keeping ${MAX_SYMBOLS_PER_REPO}`);
  return symbols.slice(0, MAX_SYMBOLS_PER_REPO);
}

const owned = (await gh(`/users/${USER}/repos?type=owner&per_page=100`)).filter(r => !r.private && !r.fork);
const repos = owned.filter(r => !SKIP.has(r.name));
const index = { user: USER, repos: {} };
let profile = "";
if (config.profileSyncUrl) {
  if (!owned.some(r => r.name === USER)) throw new Error("Public profile repo not found");
  const sha = await profileSha(USER);
  const res = await fetch(`https://raw.githubusercontent.com/${USER}/${USER}/${sha}/README.md`);
  if (!res.ok) throw new Error(`Profile README: HTTP ${res.status}`);
  const parsed = parseProfile(await res.text(), USER, repos);
  profile = profileNotes(config, parsed);
  // The page (including deploy:fast) must use the same snapshot as the prompt.
  index.profile = { sha, featured: parsed.featured };
  console.log(`Profile ${sha}: ${parsed.featured.map(p => p.name).join(", ")}`);
}
const sections = await Promise.all(
  repos.map(async (r) => {
    // Pin to a commit so the file list and what read_file fetches always agree.
    const sha = await gh(`/repos/${USER}/${r.name}/commits/${r.default_branch}`, "application/vnd.github.sha");
    const tree = await gh(`/repos/${USER}/${r.name}/git/trees/${sha}?recursive=1`);
    if (tree.truncated) console.warn(`${r.name}: tree truncated by GitHub`);
    // Symlinks (mode 120000) are skipped: extracted, one could point anywhere
    // on the build machine.
    const files = tree.tree
      .filter((f) => f.type === "blob" && f.mode !== "120000" && f.size <= MAX_FILE_BYTES && !UNREADABLE.test(f.path) && !NOISE.test(f.path))
      .slice(0, MAX_FILES_PER_REPO)
      .map((f) => ({ path: f.path, size: f.size }));
    index.repos[r.name] = { sha, files, symbols: await symbolsFor(r.name, sha, files) };

    const head = [`# repo: github.com/${USER}/${r.name}`, r.description, r.language && `language: ${r.language}`]
      .filter(Boolean)
      .join("\n");
    const readme = await fetch(`https://raw.githubusercontent.com/${USER}/${r.name}/${sha}/README.md`);
    if (!readme.ok) return head;
    const text = await readme.text();
    return `${head}\n\n${text.length > MAX_README_CHARS ? text.slice(0, MAX_README_CHARS) + "\n[readme truncated]" : text}`;
  }),
);

const about = await readFile(new URL(`../${config.notes}`, import.meta.url), "utf8");
const out = [profile, about, ...sections].join("\n\n").replace(/<!--[\s\S]*?-->/g, "");
await writeFile(new URL("../src/knowledge.md", import.meta.url), out);
await writeFile(new URL("../src/repos.json", import.meta.url), JSON.stringify(index));

const fileCount = Object.values(index.repos).reduce((n, r) => n + r.files.length, 0);
console.log(`src/knowledge.md: ${out.length} chars from ${config.notes} + ${repos.length} public repos: ${repos.map((r) => r.name).join(", ")}`);
const symbolCount = Object.values(index.repos).reduce((n, r) => n + r.symbols.length, 0);
console.log(`src/repos.json: ${fileCount} readable files, ${symbolCount} symbols, ${Math.round(JSON.stringify(index).length / 1024)} KiB`);
