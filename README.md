<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/resolve-logo-dark.svg"><img src="docs/assets/brand/resolve-logo.svg" alt="Resolve" width="240"></picture></p>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/v6/hero-dark.svg"><img src="docs/assets/v6/hero-light.svg" alt="Resolve 0.3.0, for Claude Code and Cursor. The right part. Every screen. Your AI asks Resolve which real components to use, in Figma or in code, builds the screen with them, then checks it. Resolve only reads. It reads the Figma library, the coded components, or the MDIL knowledge layer, and the AI builds a checked Figma screen or HTML prototype." width="100%"></picture>

<p align="center"><a href="#quick-start"><b>Quick start</b></a> · <a href="#install">Install</a> · <a href="INSTALL-FOR-AI.md">Install for AI</a> · <a href="docs/REFERENCE.md">Full reference</a></p>

<p align="center">
	<a href="https://github.com/TANISHQBAFNA/resolve/actions/workflows/ci.yml"><img src="https://github.com/TANISHQBAFNA/resolve/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
	<a href="LICENSE"><img src="https://img.shields.io/badge/license-use%20only-lightgrey.svg" alt="License: use only"></a>
	<a href="package.json"><img src="https://img.shields.io/badge/version-0.3.0-2dd4bf.svg" alt="Version 0.3.0"></a>
	<a href="package.json"><img src="https://img.shields.io/badge/node-%E2%89%A522.12-339933.svg" alt="Node 22.12 or newer"></a>
	<a href=".claude-plugin/plugin.json"><img src="https://img.shields.io/badge/plugin-Claude%20Code-d97757.svg" alt="Claude Code plugin"></a>
	<a href=".cursor-plugin/plugin.json"><img src="https://img.shields.io/badge/plugin-Cursor-555555.svg" alt="Cursor plugin"></a>
</p>

## What it does

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/v4/what-dark.svg"><img src="docs/assets/v4/what-light.svg" alt="01 Learn: it reads every component, variant and property, with /design-system. 02 Match: it picks the right part from its name or your words, with /find. 03 Check: it flags retired, detached and hard-coded parts, with fixes, with /check." width="100%"></picture>

Resolve gives your AI two things about your design system: **what your components are** (variants, properties, real examples and code) and **how to use them** (a short always-on rule and screen recipes). Your AI asks Resolve before it draws. Resolve only reads. It never draws and never changes your Figma file.

> [!NOTE]
> The pictures use **Acme**, a made-up design system. They are illustrations, not screenshots.

## Quick start

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/v4/quick-dark.svg"><img src="docs/assets/v4/quick-light.svg" alt="Quick start in four steps: 1 Learn your library with /design-system, 2 Find a part with /find, 3 Ask your AI to design the screen, 4 Check it with /check." width="100%"></picture>

1. **Learn your library.** Paste the link to your design system file.

   ```
   /design-system https://www.figma.com/design/ACMEUI/Acme
   ```

   You see how many components it learned, how many are retired, and where it saved them.

2. **Find a part.** Use its name if you know it, or your own words.

   ```
   /find payee picker
   ```

   ```text
   name: Payee picker | figmaNodeId: 30:30 | fileKey: ACMEUI | why: used 4× in file | ex: 20:31
   ```

3. **Build a screen.** Ask in plain words.

   > Design the Send money screen in the Acme Payments app using Resolve.

4. **Check it.** Paste the link to that one screen.

   ```
   /check https://www.figma.com/design/ACMEUI/Acme?node-id=20-40
   ```

   ```text
   FAIL
   deprecated:
     - name: Old Button | figmaNodeId: 30:50 | fileKey: ACMEUI | status: deprecated
   ```

   The Acme Send money screen still uses the retired Old Button, so it fails. Swap it for Button and check again.

The output lines are shortened from real runs on the Acme example library.

## Install

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/v4/install-dark.svg"><img src="docs/assets/v4/install-light.svg" alt="Claude Code and Cursor each install the Resolve plugin. Resolve connects to your Figma library with a token and a file key, such as ACMEUI. Needs Node 22.12 or newer and a Figma Dev or Full seat." width="100%"></picture>

You need Node 22.12 or newer, Claude Code or Cursor, and a Figma Dev or Full seat.

**Claude Code.** Type these two lines in the chat:

```
/plugin marketplace add TANISHQBAFNA/resolve
```

```
/plugin install resolve@resolve
```

**Cursor.** Type this in the chat, then install **resolve**:

```
/add-plugin https://github.com/TANISHQBAFNA/resolve
```

Then fill in your **Figma token** and the **library file key**. For the code workflow, set **Workflow mode** and **Code repo folder** instead (or as well). The key is the id in the file link: in `figma.com/design/ACMEUI/Acme` it is `ACMEUI`. Never put the token in a file.

**Or let your AI install it in one project.** Paste this into the chat:

> Install Resolve from https://github.com/TANISHQBAFNA/resolve — follow INSTALL-FOR-AI.md

**Grok Bot, Codex and other MCP agents.** Resolve is a standard MCP server, so any agent that can add one can use it. Steps for Grok Bot and Codex are in [INSTALL-FOR-AI.md](INSTALL-FOR-AI.md).

Claude Desktop and by-hand steps: [Install in detail](docs/REFERENCE.md#install-in-detail).

## Check a screen

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/v4/check-dark.svg"><img src="docs/assets/v4/check-light.svg" alt="A check on the Acme Send money screen fails with two problems: 1, the button is detached, so use the library Button; 2, the colour #1A73E8 is hard-coded, so use the token color/primary. The Payee picker comes from your library. Beside it, the phone screen with both problems pinned on the Pay now button." width="100%"></picture>

Every problem comes with its fix. Retired parts, detached parts, hard-coded values, wrong property values and accessibility are all checked.

## From design to code

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/v4/code-dark.svg"><img src="docs/assets/v4/code-light.svg" alt="The Acme code map. Button links to acme-button, Text field to acme-text-field and Payee picker to acme-payee-picker. Old Button is retired: use Button. Avatar has no code twin yet, so stop and ask." width="100%"></picture>

The code map says which Figma part is which code part. Resolve can read your component package and suggest pairs. A suggestion is not the truth: someone confirms it. Only a confirmed pair shows on `/parts` and `/handoff`. If a part has no confirmed pair, stop and ask. Details: [Code map in the reference](docs/REFERENCE.md#scan-suggest-review).

## Figma or code

One engine, two workflows. Your words pick the workflow: "design this in Figma" uses the Figma part, "build an HTML prototype" uses the code part. Only that part's rules and tools load. If your words do not say, Resolve uses `mode` in `.resolve/config.json`, and if that is not set it asks one short question.

```json
{ "mode": "code", "repoPath": "../design-system", "cssEntry": "css/ds.css", "theme": "theme/tokens.css" }
```

`mode` is `figma`, `code` or `both` (override with `RESOLVE_MODE`; `RESOLVE_REPO_PATH`, `RESOLVE_CSS_ENTRY` and `RESOLVE_THEME` override the rest). With no `mode`, a set `repoPath` means `both`, otherwise `figma`, so existing installs behave as before.

The code workflow reads a repo of HTML/CSS and builds a catalog of its real components (classes, variants, markup, deprecated classes, tokens). `/learn-code` builds it, `/pick-code` picks parts, `/check-html` checks a screen. The same steps run in a shell: `resolve code scan`, `resolve code pick "<need>"`, `resolve code check <file.html>`. `resolve mode` shows what is active. Resolve only reads the repo.

### Use MDIL for coded components

Add this to your project's `.resolve/config.json`. Only use a trusted MDIL CLI: Resolve runs that file with Node.

```json
{
  "mode": "code",
  "provider": "mdil",
  "repoPath": ".",
  "cssEntry": "css/ds.css",
  "mdil": {
    "cli": "~/MDIL-plugin/mdil-plugin/engine/cli.mjs",
    "home": "~/MDIL-knowledge",
    "client": "acme",
    "project": "acme-trade"
  }
}
```

`repoPath` is required: set it to the client folder your screens and their stylesheets are in (an absolute path, or relative to the project root; `~` is not expanded here). Set `cssEntry` to the stylesheet a screen links, relative to `repoPath`: replies name it, and a page that does not load it fails the check. A broken stylesheet link, or a class styled only inside the page, is an error. MDIL supplies the components, but without `repoPath` the check cannot find stylesheets linked from screens in subfolders and reports their classes as unknown. Use your registered client or project (or both). `home` is optional. For offline use replace `cli` with `snapshot`, a path to a scoped [v1 export](fixtures/facts-contract.v1.json). Relative paths start at the project root. `auto` (default) uses MDIL when configured; `standalone` keeps the local scanner. A failed MDIL read never falls back to a local catalog.

Run `resolve brief "payment"`, `resolve pick "button"`, `resolve configure <tag>` and `resolve check sample.html --strict`. Without `--strict`, findings do not fail the command. The corresponding MCP tools are `code_brief`, `code_pick`, `code_configure` and `code_check`. In MDIL mode, skip `code_scan` (it only reads scoped facts and saves no catalog). `configure` also accepts a readable name such as `data-table` and otherwise lists close matches. A deprecation MDIL limits to one case is a warning and appears under `avoidWhen`. Confirm recipes in MDIL. Use `mode: "both"` for Figma joins; identifiers select candidates, not approval.

## Commands

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/v4/commands-dark.svg"><img src="docs/assets/v4/commands-light.svg" alt="A command palette listing /design-system, /find, /check, /parts, /handoff, /brief and /spec, each with what it does." width="100%"></picture>

| Type | You get |
| --- | --- |
| `/design-system <link>` | Resolve learns that Figma file and saves its components. |
| `/find <phrase>` | The right component, a weak match marked as weak, or "no match". |
| `/check <link>` | Pass, or the retired, wrong and unknown parts plus proper-use problems. |
| `/parts <link>` | Each component on the screen and its mapped code twin. Unmapped means stop and ask. |
| `/handoff <link>` | A developer build sheet for the screen. Mapped code twins only. |
| `/brief` | Asks up to 3 quick questions before Resolve picks parts. |
| `/code-map` | One command: the import map, package scan/suggest/review, and coded joins (`--pairs`, `--unmatched`, `--suggest`). |
| `/spec <link>` | Reads a Figma spec and maps each screen requirement to a real component, or says no match. |
| `/learn-code [folder]` | Code workflow. Reads the repo and learns its real classes, variants and tokens. |
| `/pick-code <need>` | Code workflow. The right coded component, with its classes and markup. |
| `/check-html <file>` | Code workflow. Unknown or deprecated classes, missing base classes, hard-coded values. |
| `/resolve-status` | What is learned, whether the token and rule are set, and what to do next. |

## Learn more

| Topic | Where |
| --- | --- |
| A brief before the screens | [Design brief](docs/design-brief.md) |
| How it works, step by step | [How it works in detail](docs/REFERENCE.md#how-it-works-in-detail) |
| Proper-use checks | [Check that a screen uses the library properly](docs/REFERENCE.md#check-that-a-screen-uses-the-library-properly) |
| Accuracy and honesty rules | [Accuracy and honesty rules](docs/REFERENCE.md#accuracy-and-honesty-rules) |
| Every command and option | [Every command](docs/REFERENCE.md#every-command) |
| Team files (synonyms, code map) | [Team config files](docs/REFERENCE.md#team-config-files) |
| What is not tested yet | [Limits](docs/REFERENCE.md#limits-what-is-not-tested-yet) |
| Questions and words | [Questions designers ask](docs/REFERENCE.md#questions-designers-ask) · [Words used here](docs/REFERENCE.md#words-used-here) · [FAQ](docs/REFERENCE.md#faq) |
| Build Resolve yourself | [For developers](docs/REFERENCE.md#for-developers) |
| Other guides | [Designer guide](docs/GUIDE.md) · [Recipes](docs/RECIPES.md) · [How to use the parts](docs/SOCI.md) · [Architecture](docs/ARCHITECTURE.md) |
| Upgrading from an older version | [Upgrading from the old names](#upgrading-from-the-old-names) |
| What a component means to Resolve | [What a component means](docs/REFERENCE.md#what-a-component-means) |

Optional add-ons: [`addons/README.md`](addons/README.md).

**Version history → [wiki](https://github.com/TANISHQBAFNA/resolve/wiki/Version-history)**

## License

You may install and use Resolve, unchanged, inside your AI tools (Claude Code, Cursor and similar). You may not modify, copy, redistribute or build other products from it without written permission. Earlier MIT versions stay MIT for those copies. See [`LICENSE`](LICENSE).

## Upgrading from the old names

Used Resolve when it had its old name? Your old settings still work.

Older versions used the setting `GRAPHIFY_HOME` and a project folder named `.graphify/`. Both still work: if the new `RESOLVE_HOME` / `.resolve/` exist they win, otherwise the old ones are read. Nothing is moved or deleted for you. To switch, rename the whole old folder to `.resolve/` (for example `mv .graphify .resolve`) and set `RESOLVE_HOME` if you used the old setting. Do not keep both folders. Resolve reads each file from the new folder first. For some files it falls back to the old folder when the new one does not have them: `code-map.json`, `synonyms.json`, `icon-libraries.json`, and the learned library itself. A stale old file of those kinds could keep applying. The other team files (`recipes.json`, `bind-rules.json`, `context-packs.json`, `library-rules.json`) are read only from the folder that holds the learned library, so once `.resolve` has one, the old copies are ignored.
