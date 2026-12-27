---
name: wordpress-submission-check
description: Check whether a WordPress plugin is ready to submit to the WordPress.org plugin directory. Use this when the user wants to publish, submit, or list a plugin on WordPress.org, asks if a plugin will pass review, or wants its readme.txt, plugin header, and release files checked. Reports what to fix, what to review, and what only a person can confirm.
allowed-tools: Read Glob Grep
---

# Check a plugin before submitting it to WordPress.org

Find the problems that commonly send a plugin back from review, before the user uploads it. This is a read-only check. It needs Node.js, but not PHP or a WordPress site.

## Inputs

You need the plugin folder, for example `wp-content/plugins/acme-forms`. If the user did not name one, use the current folder when it has a PHP file with a `Plugin Name` header. Otherwise ask.

The folder name is treated as the plugin's slug.

## Workflow

1. Find the current WordPress version at https://wordpress.org/download/releases/, or ask the user. Do not rely on memory. If you cannot find it, leave out `--wp-version`; the report then lists it as something to confirm.
2. Run the script. The script is in this skill's folder. Replace `<skill-folder>` with the full path of the folder that holds this file, and run it from the user's project so that relative paths still work:

```bash
node "<skill-folder>/scripts/submission-check.js" <plugin-folder> --wp-version <version>
```

3. Show the report. Do not leave out rows or change the verdict.
4. For each row under "Fix before submitting", open the file and suggest the smallest change. Do not edit files unless the user asks.
5. For each row under "Review", read the code and say whether it is a real problem here. The script cannot see the reason behind the code.
6. Go through "Confirm yourself". Answer what the code can show, and leave the rest to the user.
7. Finish with the next step: the official Plugin Check.

If a `.distignore` file exists, the script skips what it lists, because `wp dist-archive` leaves those files out of the ZIP. If there are development files and no `.distignore`, suggest adding one.

## Next step: Plugin Check

New plugins are [checked with Plugin Check](https://wordpress.org/plugins/plugin-check/) when they are uploaded. It parses PHP properly and tests more than this script does. The user can install it on a local or staging site and run:

```bash
wp plugin install plugin-check --activate
wp plugin check <plugin-slug>
```

## What the script covers

| Area | Checks |
| --- | --- |
| Plugin header | Required fields, placeholders, license, version format, `Update URI` |
| `readme.txt` | Required fields, `Stable tag` and license against the header, `Tested up to`, tags, description length |
| Files | Hidden and development files, archives, libraries WordPress already has, minified files without source, size |
| Code | Direct file access, short tags, heredoc, cURL, uploads, custom updaters, remote scripts, text domains |

It skips code in `vendor` and `node_modules`. It does not check escaping, sanitizing, nonces, SQL, prefixes, or trademarks.

## Do not

- Do not say that the plugin will be approved. People review every new plugin.
- Do not submit the plugin or upload files for the user.
- Do not raise `Tested up to` unless the user tested the plugin on that version.
