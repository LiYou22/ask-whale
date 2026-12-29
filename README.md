# ask-whale

a little whale for your github profile that answers questions about your work. it reads your public repos (readmes *and* code), answers in a few sentences, and cites the file and lines it got the answer from.

![ask-whale demo](docs/demo.gif)

**try mine:** https://ask-whale.ask-whale.workers.dev

## get your own whale in three steps

you'll need a free [cloudflare](https://dash.cloudflare.com/sign-up) account and a deepseek api key from [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys).

1. **clone it**
   ```sh
   git clone https://github.com/LiYou22/ask-whale && cd ask-whale && npx pnpm@10 install
   ```
2. **run setup.** it asks for your github username, logs you into cloudflare, creates the turnstile bot check, asks for your deepseek key, and deploys.
   ```sh
   npx pnpm@10 run setup    # `run` matters: plain `pnpm setup` is a pnpm builtin
   ```
3. **paste the badge** it prints into your profile readme. that's it.

<details>
<summary>or use the deploy button</summary>

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/LiYou22/ask-whale)

cloudflare copies this repo into your github and deploys it. it asks for `DEEPSEEK_API_KEY` and `TURNSTILE_SECRET` on the way. afterwards, in your copy:

1. in the cloudflare dashboard → turnstile, add a widget (mode: managed) for your worker's `*.workers.dev` hostname. its secret is `TURNSTILE_SECRET`.
2. edit `whale.config.json`: your github username, name, and the widget's site key. remove `profileSyncUrl` unless you have configured your own profile sync.
3. push. cloudflare redeploys.

`pnpm run setup` does all of this for you, which is why it's the recommended path.
</details>

## put it on your profile

the worker serves the badge itself, so there's nothing to copy into your profile repo:

```html
<a href="https://YOUR-WHALE.workers.dev"><picture><source media="(prefers-color-scheme: dark)" srcset="https://YOUR-WHALE.workers.dev/badge-dark.svg"><img alt="ask me anything about my work" src="https://YOUR-WHALE.workers.dev/badge-light.svg" height="22"></picture></a>
```

`setup` prints this with your real address filled in.

## make it yours

by default, edit these two files:

| file | what |
|---|---|
| `whale.config.json` | github username, name, contact link, featured projects for `/projects`, example questions, caption, repos to skip, turnstile site key, and optionally your own ascii mascot (`mascot.art`, `mascot.moods`) |
| `knowledge/about.md` | a few public lines about you. **anything here can be quoted to any visitor** |

this instance sets `profileSyncUrl` to the public worker URL in `whale.config.json`. the build reads the public `<user>/<user>` profile README at a single commit. it takes school, focus and optional hobbies from the terminal intro, and uses the project links and descriptions for `/projects`, example questions and chat context. `knowledge/about.md` holds optional extra notes.

to use this mode, follow [the profile format](https://github.com/LiYou22/LiYou22/blob/main/README.md). keep the `❯ intro` and `❯ selected-projects` headings in bold HTML, with one linked public repo per line. a malformed profile or unavailable project stops the build before deployment. remove `profileSyncUrl` for manual configuration. setup does this automatically when you switch owners.

the whale also reads the readme of every public, non-fork repo you own, and can open their files when a question needs code.

## model and costs

the worker uses `deepseek-flash` with thinking disabled. it allows 20 questions per person and 100 total per day. change `MODEL`, `PER_IP_DAILY` and `GLOBAL_DAILY` in `wrangler.toml`. costs depend on [deepseek token pricing](https://api-docs.deepseek.com/quick_start/pricing) and how much code the whale reads.

for an existing worker, run `pnpm exec wrangler secret put DEEPSEEK_API_KEY` before deploying. paste the key when prompted. if you don't set `HISTORY_KEY`, changing the api key invalidates open chats.

## how it stays safe

- **public repos only.** private repos never make it into the file list, and the whale can only open files on that list.
- **signed history.** tampered chat history gets rejected.
- **rate limited.** a bot check on every question, plus daily caps per person and overall.
- **safe rendering.** answers can't inject html or images.
- **no chat logs.** questions go to the deepseek api, but the worker keeps nothing.

## keep it fresh

knowledge is a snapshot from the last deploy. `.github/workflows/refresh.yml` redeploys daily and on pushes to main. with profile sync enabled, other hourly runs compare the latest profile commit to the deployed `/profile.json` and skip the rebuild when unchanged. a failed deployment leaves the old commit live for the next check.

add two repository secrets to enable deployment:

- `CLOUDFLARE_API_TOKEN`: dashboard → my profile → api tokens → "edit cloudflare workers" template
- `CLOUDFLARE_ACCOUNT_ID`: dashboard → workers & pages, right sidebar

## develop

```sh
cp .dev.vars.example .dev.vars     # add a deepseek key; turnstile test key is in there
npx pnpm@10 run dev
npx pnpm@10 run deploy:fast        # page/prompt changes only, skips the github fetch
```
