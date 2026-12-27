# WordPress DevKit

Build, diagnose, and ship WordPress work with fewer guessy shortcuts.

WordPress DevKit gives Claude Code, and [other agents](#other-agents), focused workflows for the moments that normally cost the most time: starting a safe plugin or block theme, untangling a white screen, reviewing PHP before release, building Gutenberg blocks, and preparing a migration without damaging serialized data.

It is designed for developers and agencies working on real WordPress sites. It does not connect to your hosting account, database, or analytics service. It works in the project folder you open and asks before anything that could alter a live site.

![A real WordPress Docker smoke page, showing the DevKit dynamic block rendered by WordPress.](docs/assets/docker-smoke.png)

## Try it in two minutes

In a terminal:

```bash
claude plugin marketplace add mohitkale/wordpress-devkit
claude plugin install wordpress-devkit@wordpress-devkit-marketplace
```

Then open a WordPress site, theme, or plugin folder in Claude Code and ask for a read-only review:

```text
/wordpress-devkit:wordpress-security-audit ./wp-content/plugins/your-plugin
```

More ways to install are [below](#install). The advice targets WordPress 7.2 and PHP 8.3, checked against the official handbooks in December 2026.

## Why install it

- Start with WordPress-shaped code, not a generic PHP scaffold. The theme, plugin, and block workflows use WordPress conventions from the first file.
- Diagnose failures calmly. The debugging workflow moves from the error log to a likely root cause and a safe confirmation step.
- Catch the security mistakes that matter before release: unsafe output, request data, nonces, SQL, capabilities, and direct-file access.
- Make database migrations less risky. The migration workflow always puts backup and dry-run steps ahead of a real replacement and protects `guid` values.
- Keep routine maintenance intentional. Cache flushing and hardening checks are explicit commands, with practical warnings for production use.

```mermaid
flowchart LR
    A["WordPress project"] --> B["Your agent + WordPress DevKit"]
    B --> C["Create safely\nTheme, plugin, block"]
    B --> D["Investigate clearly\nLogs, PHP, conflicts"]
    B --> E["Ship confidently\nSecurity, migration, hardening"]
    C --> F["Your WordPress site"]
    D --> F
    E --> F
```

## Install

The full plugin is for **Claude Code**. It is not a generic uploadable extension for the Claude desktop chat app. Anthropic supports a ZIP as a temporary Claude Code session load, while a GitHub marketplace is the right path for an install that stays available and receives updates. See Anthropic’s [plugin guide](https://code.claude.com/docs/en/plugins) and [marketplace guide](https://code.claude.com/docs/en/plugin-marketplaces).

### Recommended: install from GitHub

Start Claude Code in any project and run:

```text
/plugin marketplace add mohitkale/wordpress-devkit
/plugin install wordpress-devkit@wordpress-devkit-marketplace
/reload-plugins
```

You need a current Claude Code version with the `/plugin` command. Claude Code runs on macOS and Windows. On Windows, Git Bash or WSL is usually the smoothest environment for WordPress CLI work; Docker Desktop works from either when its integration is enabled.

### Try a downloaded ZIP for one session

Download the release artifact built by `scripts/package-plugin.sh`, then launch Claude Code with the archive. ZIP session loading requires Claude Code 2.1.128 or later.

macOS / Linux:

```bash
claude --plugin-dir "$HOME/Downloads/wordpress-devkit-1.3.0.zip"
```

Windows PowerShell:

```powershell
claude --plugin-dir "$HOME\Downloads\wordpress-devkit-1.3.0.zip"
```

Windows Git Bash:

```bash
claude --plugin-dir "$HOME/Downloads/wordpress-devkit-1.3.0.zip"
```

The ZIP is not uploaded to Claude.ai; it is read locally by the Claude Code process for that session. For a persistent install, use the marketplace steps above.

### Other agents

The skills use the open [Agent Skills](https://agentskills.io) format, so other agents that support it, such as Codex and Cursor, can use them too. From your project folder:

```bash
npx skills add mohitkale/wordpress-devkit
```

Then ask in plain words, for example "Is ./wp-content/plugins/your-plugin safe to release?" To get one skill only, add `--skill wordpress-security-audit`.

This adds the skills. The commands, agents, and automatic hints are part of the Claude Code plugin. The package follows the format, and each skill is tested on its own outside the plugin, but it has not been tested in Codex or Cursor yet.

### Develop from this checkout

```bash
git clone https://github.com/mohitkale/wordpress-devkit.git
cd wordpress-devkit
claude --plugin-dir .
```

Run `/help` to confirm the namespaced commands are available.

## What you can ask for

Use plain language, or call a workflow directly. In other agents, use the part after the colon as the skill name. `doctor`, `flush`, and `hardening-check` are only in Claude Code.

| Situation | Ask your agent | Claude Code command |
| --- | --- | --- |
| Start a block theme | “Create a block theme named acme-studio in this WordPress install.” | `/wordpress-devkit:wordpress-theme-init acme-studio` |
| Start a plugin | “Scaffold a secure plugin named acme-forms.” | `/wordpress-devkit:wordpress-plugin-scaffold acme-forms` |
| Recover a broken site | “The site returns 500 after a plugin update. Investigate it.” | `/wordpress-devkit:wp-debug site returns 500 after plugin update` |
| Review release risk | “Audit this plugin for WordPress security issues.” | `/wordpress-devkit:wordpress-security-audit ./wp-content/plugins/acme-forms` |
| Add a block | “Create a dynamic latest-posts block.” | `/wordpress-devkit:gutenberg-block latest-post dynamic` |
| Move a site safely | “Plan a staging-to-production URL migration.” | `/wordpress-devkit:wordpress-db-migration https://staging.example.com https://example.com` |
| Check the environment | “Is this WordPress project ready for maintenance?” | `/wordpress-devkit:doctor` |
| Clear only the common caches | “Flush the WordPress caches after this deploy.” | `/wordpress-devkit:flush` |
| Submit to WordPress.org | “Is this plugin ready for the WordPress.org directory?” | `/wordpress-devkit:wordpress-submission-check ./wp-content/plugins/acme-forms` |
| Make a release-readiness pass | “Run the WordPress hardening check.” | `/wordpress-devkit:hardening-check` |

For a multi-version WordPress or PHP upgrade, ask Claude Code to create an upgrade plan. The specialist checks the current site state, builds a compatibility matrix, and includes a staging-first rollback plan instead of guessing version compatibility.

### Check a plugin before you submit it

`wordpress-submission-check` reads a plugin folder and lists what is likely to send it back from WordPress.org review, with a link to each rule. It needs no PHP or WordPress site. This is a shortened report for a test plugin in this repository:

```text
**Not ready: 9 to fix, 5 to review.**

| Problem                                                               | Where      |
| `Plugin URI` is still a placeholder                                   | main.php   |
| Remove `Update URI`; the directory provides updates                   | main.php   |
| `Tested up to: 6.8.3` is older than the current WordPress 7.2         | readme.txt |
| `Stable tag: 1.1.0` does not match `Version: 1.2.0` in main.php       | readme.txt |
```

It comes before the official [Plugin Check](https://wordpress.org/plugins/plugin-check/), not instead of it, and it cannot promise approval.

## What stays safe by default

- Security and hardening reviews are read-only. They report evidence and fixes; they do not rewrite your code.
- Migration guidance generates a reviewed plan first. It never runs a database migration for you.
- Debugging keeps errors out of a production visitor’s screen and avoids printing database credentials or WordPress salts.
- Cache flushing warns when a production cache rebuild may add load.
- No agent enforces a safety rule automatically here. The rules are written in each skill as instructions, so they apply in every agent. The hooks in the Claude Code plugin add short hints and block nothing.
- The session hook only detects local WordPress markers and adds a short in-session hint. It does not send data to a service operated by this project. Details: [PRIVACY.md](PRIVACY.md).

## Tested WordPress flow

The repository includes a lightweight Docker Desktop smoke test. It launches WordPress 7.2, PHP 8.3, WP-CLI 3.0, and MariaDB 11.4, then:

1. Activates a fixture plugin with a WordPress block registration.
2. Activates a fixture block theme.
3. Renders the dynamic block on a real WordPress front page, shown in the screenshot above.
4. Runs the safe cache commands.
5. Runs a URL `search-replace` dry run and confirms the stored value did not change.
6. Runs the official Plugin Check on the submission test plugins and confirms that it agrees about which ones are ready.

It runs on every pull request. To run it yourself, start Docker Desktop and then:

```bash
tests/docker/smoke.sh
```

The suite removes only its own `wordpress-devkit-smoke` containers, network, and volume when it finishes. Use `KEEP_STACK=1 tests/docker/smoke.sh` if you want the temporary test site to remain available at `http://localhost:8088` for inspection.

## Release checks

```bash
node tests/run.js
claude plugin validate .
scripts/package-plugin.sh
```

The package command creates `dist/wordpress-devkit-<version>.zip` with the plugin root at the archive root, ready for a local ZIP-session test.

## Support and privacy

Please use [GitHub Issues](https://github.com/mohitkale/wordpress-devkit/issues) for support and bug reports. The optional email field has deliberately been omitted from public plugin metadata: an email in `plugin.json` is visible to everyone who can view the repository and is more likely to attract spam than provide a useful installation benefit.

This project is MIT-licensed. See [LICENSE](LICENSE).
