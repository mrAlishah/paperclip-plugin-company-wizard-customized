# Set up the Studio on another computer

Tested on 2026-12-27 on Debian 13 x86_64 (container, no model account): Node 24.22, npm 11.19, Paperclip 2026.1221.0, plugin 0.9.6. Not tested on Windows; use Linux or WSL2 there.

You need Node 24.11 or newer, Git, and pnpm 11 (`npm install -g pnpm@11`). Do not run Paperclip as root: its PostgreSQL refuses to start.

## 1. Build and test the plugin

```bash
git clone --branch mydevelop https://github.com/mrAlishah/paperclip-plugin-company-wizard-customized.git
cd paperclip-plugin-company-wizard-customized
pnpm install --frozen-lockfile
pnpm typecheck && pnpm test:logic && pnpm test
mkdir -p ~/packages ~/plugins/company-wizard
npm pack --pack-destination ~/packages
tar -xzf ~/packages/starlein-paperclip-plugin-company-wizard-0.9.6.tgz -C ~/plugins/company-wizard --strip-components 1
```

## 2. Install Paperclip at a fixed version

```bash
mkdir -p ~/paperclip && cd ~/paperclip && npm init -y
npm install paperclipai@2026.1221.0
npm install-scripts approve @embedded-postgres/linux-x64
npm rebuild @embedded-postgres/linux-x64
npx paperclipai onboard --yes --bind loopback
```

npm 11 skips install scripts, and PostgreSQL needs this one. The last command also starts Paperclip on `http://localhost:3100`. Later, start it with `npx paperclipai run`, or as a service with `npx paperclipai service install` (not tested here).

## 3. Install the plugin

With Paperclip running, in a second terminal:

```bash
cd ~/paperclip && npx paperclipai plugin install --local ~/plugins/company-wizard
```

## 4. Create the Studio company

1. Create an empty company in Paperclip and turn on board approval for new agents in its settings. Without it the wizard refuses the Studio preset, because each new agent would call its model at once.
2. Open Company Wizard, choose **Update existing company**, that company, and the **studio** preset.
3. Expect 13 agents in `pending_approval` and 0 runs.
4. Connect Claude and OpenAI in Paperclip as personal accounts ("Just me") with agent access on. The template already sets each agent's model and tells it to use your default account; see [Standard agent settings](STUDIO-OPERATIONS.md#standard-agent-settings-template-040).
5. Set a company run limit, then approve only the hires you need. An approval can call the model once.

## What GitHub does not carry

This repository is public and holds only the plugin. Companies, tasks, run history, provider sign-ins and hand-written text in `AGENTS.md` stay on the old computer. Never commit a Paperclip data folder or a backup of one: it contains keys. A data folder also cannot be copied from macOS to Linux, because PostgreSQL files and stored paths do not fit. To move a company, use `npx paperclipai company export` and `company import`, and read "After importing the Master Template" in [STUDIO-OPERATIONS.md](STUDIO-OPERATIONS.md).
