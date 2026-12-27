---
description: Clear WordPress caches in one pass. Runs rewrite-rules flush, object-cache flush, and expired-transient delete when wp-cli is available, and explains how to reset opcache. Use after deploying a plugin or theme update when the site does not reflect the change.
allowed-tools: Bash(wp rewrite *) Bash(wp cache *) Bash(wp transient *) Bash(wp --info *) Read
---

# Flush WordPress caches

Clear the three caching layers WP-CLI can reach, in order, then cover opcache. Stop and report if wp-cli is not available or the cwd is not a WordPress install.

## Pre-flight

1. Confirm wp-cli is installed and can find the install:

```bash
wp --info 2>&1 | head -5
```

If this fails, stop and tell the user to install wp-cli or to run this command from inside the WordPress root.

2. Confirm cwd is a WordPress install. Read `wp-config.php` (existence only, not contents). If missing, stop.

## Workflow

Run each step, and report success or failure separately. Do not halt on the first failure; continue and report at the end.

1. Flush rewrite rules (fixes "page not found" after permalink or post-type changes):

```bash
wp rewrite flush --hard 2>&1
```

2. Flush the object cache (fixes stale data when Redis, Memcached, or the built-in cache is in use):

```bash
wp cache flush 2>&1
```

3. Delete expired transients:

```bash
wp transient delete --expired 2>&1
```

If the site uses an external object cache, `transient delete` may be a no-op because transients live in the object cache. Still safe to run.

4. Tell the user how to reset opcache if changed PHP files still seem stale. Do not use `wp eval 'opcache_reset();'`: WP-CLI runs in its own PHP process, so that does not clear the web server's cache. Reloading PHP-FPM does (for example `sudo systemctl reload php8.3-fpm`), and many hosts have a button for it. The user runs this step.

## Output format

```
WordPress cache flush
---------------------
Rewrite rules:     flushed (hard)
Object cache:      flushed
Expired transients: 3 deleted
opcache:           not reachable from WP-CLI; reload PHP-FPM if PHP changes look stale

Next: reload the affected page in a fresh browser to verify the change is live.
If the issue persists, check:
- Page caching plugin (WP Super Cache, W3 Total Cache, LiteSpeed): flush from plugin settings.
- CDN (Cloudflare, Fastly): purge at the CDN edge.
- Browser cache: hard reload with Ctrl+Shift+R.
```

If any step fails (for example, `wp rewrite flush` returns "Error: .htaccess file is not writable"), print the exact error line and a one-line fix hint.

## Do not

- Do not run `wp cache flush` on a busy production site without warning. It is fast but can momentarily increase database load when the cache rebuilds.
- Do not run `wp transient delete --all`. Only expired transients are deleted by default. `--all` would invalidate intentionally long-lived transients.
- Do not touch the page-cache plugin's cache automatically. Different plugins have different commands (`wp super-cache flush`, `wp w3-total-cache flush`); tell the user which command to run for their specific setup.
