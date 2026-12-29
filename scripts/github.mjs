// /users/<user>/repos only ever lists public repos, and private ones are filtered
// again below, so private code can't reach the prompt. A token is optional and
// only raises the rate limit (60/hour anonymous); in GitHub Actions it's the
// workflow's own GITHUB_TOKEN.
export const auth = process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};

export async function gh(path, accept = "application/vnd.github+json") {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { "user-agent": "ask-whale-build", accept, ...auth },
  });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return accept.endsWith("sha") ? (await res.text()).trim() : res.json();
}

export async function profileSha(user) {
  const sha = await gh(`/repos/${user}/${user}/commits/HEAD`, "application/vnd.github.sha");
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("Invalid GitHub profile commit");
  return sha;
}
