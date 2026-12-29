// Hourly runs compare against the deployed snapshot, not the last attempted build.
import { loadConfig } from "./config.mjs";
import { profileSha } from "./github.mjs";

const { github, profileSyncUrl } = await loadConfig();
let refresh = false;
if (profileSyncUrl) {
  const sha = await profileSha(github);
  const url = new URL("/profile.json", profileSyncUrl);
  url.searchParams.set("head", sha);
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (response.status === 404) {
    refresh = true;
  } else {
    if (!response.ok) throw new Error("Profile version check: HTTP " + response.status);
    const live = await response.json();
    refresh = live.user !== github || live.sha !== sha;
  }
  console.error("Profile " + sha + (refresh ? " needs a refresh" : " is already live"));
}
console.log("refresh=" + refresh);
