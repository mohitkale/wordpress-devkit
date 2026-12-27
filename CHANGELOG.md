# Changelog

All notable changes to this plugin are documented here.

The format is based on Keep a Changelog, and this plugin uses semantic versioning.

## [1.3.0] - 2026-12-27

### Added

- The skills now work in other agents that read the [Agent Skills](https://agentskills.io) format. Install them with `npx skills add mohitkale/wordpress-devkit`.
- A portable `plugin.json`, and tests that check every skill against the format and run its script from a copy of the skill folder alone.

### Changed

- Five skills now say "wordpress" in their name: `wordpress-theme-init`, `wordpress-plugin-scaffold`, `wordpress-db-migration`, `wordpress-security-audit`, and `wordpress-submission-check`. Some agents choose a skill by its name alone, and `theme-init` also clashed with a Shopify skill. The old Claude Code commands, such as `/wordpress-devkit:theme-init`, still work.
- Scripts and reference files moved into the skills that use them. If you ran `scripts/submission-check.js` directly, it is now `skills/wordpress-submission-check/scripts/submission-check.js`.
- Claude Code now asks before it runs the submission script. The rule that skipped this question used a path that only works in Claude Code.

## [1.2.0] - 2026-12-27

### Added

- `/wordpress-devkit:submission-check` checks a plugin's header, `readme.txt`, files, and code against the WordPress.org directory rules before you submit it. It lists what to fix, what to review, and what only you can confirm.
- Tests for the new check, including one that runs it on the plugin scaffold, and a CI step that compares it with the official Plugin Check.

## [1.1.1] - 2026-12-27

### Fixed

- The security checklist no longer recommends `maybe_unserialize` for user data, which can allow object injection. It now recommends JSON.
- Nonce examples unslash and sanitize the value first, and are always paired with a capability check.
- The checklist explains that the `xmlrpc_enabled` filter does not close XML-RPC, that `the_content` does not sanitize, and that `debug.log` can be readable from the web.
- `/wordpress-devkit:flush` no longer claims to reset the web server's opcache through WP-CLI, which cannot reach it.
- The plugin scaffold adds the `Tested up to` header and drops `load_plugin_textdomain()`, which WordPress no longer needs.
- `wp core download --force` in the debugging guide now keeps the installed version instead of upgrading the site.
- `claude plugin validate` passes on older Claude Code versions that reject `displayName`.

### Changed

- Block builds use `@wordpress/scripts` 38 and `--source-path`, with the WordPress 6.8 registration call for plugins that have several blocks.
- New plugins and themes require PHP 8.3. `/wordpress-devkit:doctor` warns below 8.3 and fails below 7.4, the minimum for WordPress 7.
- The upgrade planner covers PHP 8.4, 8.5, and 8.6.
- The Docker smoke test uses WordPress 7.2 and WP-CLI 3.0, and now runs on every pull request.

## [1.1.0] - 2026-07-28

### Added

- A GitHub marketplace catalog so Claude Code users can install the plugin from this repository and receive versioned updates.
- A Docker Desktop smoke suite that boots WordPress and MariaDB, activates a fixture plugin and block theme, renders a dynamic block, exercises cache commands, and proves a URL migration dry-run leaves data unchanged.
- Packaging script for a direct ZIP session load with `claude --plugin-dir`.

### Changed

- Rewrote the README as a user-facing installation and workflow guide, including the tested Docker flow.
- Removed the optional public email from plugin metadata and documentation; GitHub Issues is the support route.
- Tightened the migration skill so it presents a plan without creating files, expanded the security audit to cover unsafe request input, and removed stale upgrade-version assumptions.

## [1.0.1] - 2026-04-19

### Added

- `PRIVACY.md` with data-handling disclosure for marketplace submission (Claude Code, local hooks, GitHub hosting, Anthropic product terms).

## [1.0.0] - 2026-04-18

### Added

- Initial release.
- Skill `theme-init`: scaffold a WordPress block theme with theme.json, style.css, functions.php, and templates.
- Skill `plugin-scaffold`: scaffold a WordPress plugin with header, uninstall.php, includes, and readme.txt.
- Skill `wp-debug`: diagnose WordPress white screens and fatal errors using WP_DEBUG and debug.log.
- Skill `security-audit`: review theme or plugin PHP for common WordPress vulnerabilities.
- Skill `gutenberg-block`: generate a custom Gutenberg block with block.json and edit, save, or render sources.
- Skill `db-migration`: generate safe wp-cli search-replace commands for URL migrations.
- Agent `wp-forensics`: specialized WordPress white-screen and fatal-error diagnosis.
- Agent `block-author`: specialized Gutenberg block author.
- Command `doctor`: real toolchain check. Reports PHP version and extensions, wp-cli version, composer version, and the WP_DEBUG state from wp-config.php when present.
- Hook `session-start`: Node.js detector that inspects cwd for `wp-config.php`, a `wp-content/` directory, a `style.css` with a `Theme Name:` header, a PHP file with a `Plugin Name:` header, or a `composer.json` that mentions WordPress or wp-cli. Injects a one-line context note so Claude knows which skills apply.
- Command `flush`: clears rewrite rules, the object cache, expired transients, and opcache in one pass. Useful after a plugin or theme deploy when the site does not reflect the change.
- Hook `post-tool-use`: PostToolUse hook that reacts to `wp search-replace` (with and without --dry-run), `wp plugin activate/deactivate/update`, `wp core update`, and `composer install/update` with a short follow-up note.
- Tests: `tests/run.js` with fixture directories that invoke the SessionStart hook against synthetic cwds and assert expected output.
- CI: `.github/workflows/validate.yml` runs required-file checks, plugin.json parse, skill/agent/command frontmatter, hook script syntax, em-dash scan, and the hook fixture tests on every push and PR.
- Reference file `reference/security-checklist.md`: 20-item WordPress security checklist covering ABSPATH guards, output escaping by context, input sanitization, SQL preparation, nonces, capability checks, file uploads, XSS, IDOR, CSRF, redirects, serialized data, debug disclosure, and more, with the exact WordPress APIs to use for each. Read by `security-audit` on-demand only.
- Command `hardening-check`: opt-in workflow command that chains doctor, security-audit across all active plugins and themes, file permission sanity, and debug.log review into one combined report. Read-only.
- Agent `upgrade-planner`: opt-in specialist for multi-version WordPress core and PHP upgrade planning. Builds a compatibility matrix across plugins and themes, produces a staged plan with explicit rollback steps per stage, and calls out risks specific to the site. Invoked only on explicit upgrade-planning requests.
