// The profile uses a terminal-style <pre> block. Only read its public fields
// and the selected-projects section, never arbitrary prose or HTML comments.
function plain(text) {
  return text.trim().replace(/&(amp|lt|gt|quot|#39);/g, (_, key) =>
    ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[key]);
}

export function parseProfile(readme, github, repos) {
  const text = readme.replace(/<!--[\s\S]*?-->/g, "");
  const intro = text.match(/<b>❯ intro<\/b>([\s\S]*?)<b>❯ selected-projects<\/b>/)?.[1];
  const projects = text.match(/<b>❯ selected-projects<\/b>([\s\S]*?)(?:<b>❯ |<\/pre>)/)?.[1];
  if (!intro || !projects) throw new Error("Profile README needs intro and selected-projects sections");

  const fields = {};
  for (const [, key, value] of intro.matchAll(/<b>(school|focus|fun)<\/b>[ \t]*([^<\r\n]*)/g)) {
    fields[key] = plain(value);
  }
  if (!fields.school || !fields.focus) throw new Error("Missing school or focus in profile intro");

  const names = new Map(repos.map(r => [r.name.toLowerCase(), r.name]));
  const featured = [];
  for (const line of projects.split(/\r?\n/)) {
    if (!/<a\b|https?:\/\/|\]\(/i.test(line)) continue;
    const match = line.match(/<a\s+href=["']https:\/\/github\.com\/([\w-]+)\/([\w.-]+)\/?["']\s*>([^<]+)<\/a>\s*([^<]+)$/i);
    if (!match || match[1].toLowerCase() !== github.toLowerCase()) {
      throw new Error("Expected a GitHub project link owned by " + github);
    }
    const repo = names.get(match[2].toLowerCase());
    const name = plain(match[3]);
    const desc = plain(match[4]);
    if (!repo || !name || !desc || featured.some(p => p.repo === repo || p.name === name)) {
      throw new Error("Missing, excluded or duplicate profile project: " + match[2]);
    }
    featured.push({ repo, name, desc });
  }
  if (!featured.length) throw new Error("No selected projects in profile README");
  return { fields, featured };
}

export function profileNotes(config, { fields, featured }) {
  return [
    "# about " + config.name,
    ...Object.entries(fields).map(([key, value]) => "- " + key + ": " + value),
    "- github: https://github.com/" + config.github,
    "# selected projects",
    ...featured.map(p => "- " + p.name + " (repo " + p.repo + "): " + p.desc),
  ].join("\n");
}

export function examples(name, featured) {
  const questions = ["what does " + name.toLowerCase() + " work on?"];
  if (featured[0]) questions.push("how does " + featured[0].name + " work?");
  if (featured[1]) questions.push("what is " + featured[1].name + "?");
  return questions;
}
