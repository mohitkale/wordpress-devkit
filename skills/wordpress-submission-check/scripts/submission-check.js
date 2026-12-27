#!/usr/bin/env node
"use strict";

// Checks a WordPress plugin folder against the written WordPress.org directory rules.
// It reads files only. It does not run PHP, contact any server, or replace Plugin Check.

const fs = require("fs");
const path = require("path");

const DOCS = "https://developer.wordpress.org/plugins";
const RULES = {
  header: ["Header requirements", `${DOCS}/plugin-basics/header-requirements/`],
  readme: ["Readme format", `${DOCS}/wordpress-org/how-your-readme-txt-works/`],
  issues: ["Common issues", `${DOCS}/wordpress-org/common-issues/`],
  guidelines: ["Plugin guidelines", `${DOCS}/wordpress-org/detailed-plugin-guidelines/`],
  faq: ["Developer FAQ", `${DOCS}/wordpress-org/plugin-developer-faq/`],
  pcp: ["Plugin Check", "https://wordpress.org/plugins/plugin-check/"]
};

const USAGE = "Usage: node submission-check.js <plugin-folder> [--wp-version <current WordPress version, such as 7.2>]";
const THIRD_PARTY = new Set(["node_modules", "vendor", "bower_components"]);
const DEV_FOLDERS = new Set(["node_modules", "bower_components", "test", "tests", "cypress", "coverage"]);
const VCS_FOLDERS = new Set([".git", ".svn", ".hg", ".bzr"]);
const BLOCKED_FILES = /\.(?:zip|gz|tgz|rar|tar|7z|phar|exe|bin|dmg|iso|pkg|sh|so|o|a)$/i;
const CORE_LIBRARIES = /(?:^|\/)(?:jquery(?:-\d[\d.]*)?(?:\.slim)?|jquery-ui(?:-\d[\d.]*)?|backbone|underscore|lodash|moment|codemirror|clipboard|masonry\.pkgd|plupload\.full|thickbox|twemoji|zxcvbn)(?:[.-]min)?\.js$|(?:^|\/)(?:PHPMailer|SimplePie|PasswordHash|getid3|pclzip\.lib)\.php$/i;
const ROOT_MARKDOWN = new Set(["readme.md", "license.md", "changelog.md", "contributing.md", "security.md"]);
const GPL_COMPATIBLE = /gpl|gnu general public|\bmit\b|expat|x11|apache.*2|bsd|\bisc\b|mpl.*2|cc0|public domain|unlicense|wtfpl|artistic.*2|zlib/i;

// Position of the text domain in each translation function.
const GETTEXT = {
  __: 1, _e: 1, esc_html__: 1, esc_html_e: 1, esc_attr__: 1, esc_attr_e: 1,
  _x: 2, _ex: 2, esc_html_x: 2, esc_attr_x: 2, _n_noop: 2, _n: 3, _nx_noop: 3, _nx: 4
};

// Calls that reviewers reject or ask about. "fix" blocks a submission, "review" needs a decision.
// A trailing true also searches inside strings, where hook names are.
const CODE_RULES = [
  [/\bmove_uploaded_file\s*\(/g, "fix", "`move_uploaded_file()` skips WordPress upload checks; use `wp_handle_upload()`", "issues"],
  [/\bcurl_(?:init|exec|setopt)\s*\(/g, "fix", "Direct cURL calls; use the HTTP API, such as `wp_remote_get()`", "issues"],
  [/<<<\s*["']?[A-Za-z_]/g, "fix", "Heredoc or nowdoc hides unescaped output from scanners; use normal strings", "issues"],
  [/\b(?:auto_update_plugin|pre_set_site_transient_update_plugins|site_transient_update_plugins|PucFactory|WP_GitHub_Updater)\b/g, "fix", "Custom update code; plugins in the directory must update from WordPress.org", "guidelines", true],
  [/\bcreate_function\s*\(/g, "fix", "`create_function()` was removed in PHP 8.0; use a closure", "issues"],
  [/\beval\s*\(/g, "review", "`eval()` is rarely accepted; remove it or be ready to explain it", "guidelines"],
  [/\b(?:error_reporting|date_default_timezone_set|ini_set|set_time_limit)\s*\(/g, "review", "Changes a PHP setting for the whole site; limit it to the function that needs it, or remove it", "issues"],
  [/\bload_plugin_textdomain\s*\(/g, "review", "`load_plugin_textdomain()` is not needed for plugins hosted on WordPress.org", "issues"],
  [/\b(?:activate_plugin|deactivate_plugins)\s*\(/g, "review", "Activates or deactivates plugins; you may only deactivate your own", "issues"]
];

function fail(message) {
  console.error(message);
  process.exit(2);
}

function parseArgs(argv) {
  let root = null;
  let wpVersion = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--wp-version") {
      wpVersion = argv[++i];
      if (!/^\d+\.\d+(?:\.\d+)?$/.test(wpVersion || "")) fail(`--wp-version needs a number such as 7.2.\n${USAGE}`);
    } else if (argv[i].startsWith("--") || root) {
      fail(`Unexpected argument: ${argv[i]}\n${USAGE}`);
    } else {
      root = argv[i];
    }
  }
  if (!root) fail(USAGE);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) fail(`Not a folder: ${root}`);
  return { root: fs.realpathSync(root), wpVersion: wpVersion && major(wpVersion) };
}

const major = version => version.split(".").slice(0, 2).join(".");
const compare = (a, b) => {
  const [x, y] = [a, b].map(v => v.split(".").map(Number));
  return x[0] - y[0] || (x[1] || 0) - (y[1] || 0);
};

// Supports the common .distignore patterns: names, paths, and * wildcards.
function distIgnore(root) {
  const file = path.join(root, ".distignore");
  if (!fs.existsSync(file)) return () => false;
  const patterns = fs.readFileSync(file, "utf8").split(/\r?\n/)
    .map(line => line.trim()).filter(line => line && !/^[#!]/.test(line))
    .map(line => {
      const body = line.replace(/^\/|\/$/g, "").replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*+/g, "[^/]*");
      return new RegExp(`${line.startsWith("/") || body.includes("/") ? "^" : "(?:^|/)"}${body}$`);
    });
  return rel => patterns.some(pattern => pattern.test(rel));
}

function listFiles(root, isIgnored) {
  const files = [];
  const folders = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (isIgnored(rel)) continue;
      if (entry.isDirectory()) {
        folders.push(rel);
        if (!VCS_FOLDERS.has(entry.name) && !["node_modules", "bower_components"].includes(entry.name)) walk(rel);
      } else if (entry.isFile()) {
        files.push(rel);
      }
    }
  })("");
  return { files: files.sort(), folders: folders.sort() };
}

// Returns two copies of a PHP file with the same length, so positions match:
// `text` has comments blanked, `code` also has strings and HTML blanked.
function maskPhp(source) {
  const text = source.split("");
  const code = source.split("");
  const blank = (from, to, both) => {
    for (let i = from; i < to; i++) {
      if (source[i] === "\n") continue;
      code[i] = " ";
      if (both) text[i] = " ";
    }
  };
  const shortTags = [];
  let i = 0;
  while (i < source.length) {
    const open = source.slice(i).match(/<\?(?!xml)(php\b|=)?/i);
    const start = open ? i + open.index : source.length;
    blank(i, start, false);
    if (!open) break;
    if (!open[1]) shortTags.push(start);
    i = start + open[0].length;
    blank(start, i, false);
    while (i < source.length && !source.startsWith("?>", i)) {
      const rest = source.slice(i, i + 80);
      let end = i;
      if (rest.startsWith("/*")) {
        end = source.indexOf("*/", i + 2);
        end = end < 0 ? source.length : end + 2;
        blank(i, end, true);
      } else if (rest.startsWith("//") || (rest[0] === "#" && rest[1] !== "[")) {
        while (end < source.length && source[end] !== "\n" && !source.startsWith("?>", end)) end++;
        blank(i, end, true);
      } else if (rest[0] === "'" || rest[0] === "\"" || rest[0] === "`") {
        end = i + 1;
        while (end < source.length && source[end] !== rest[0]) end += source[end] === "\\" ? 2 : 1;
        blank(i + 1, end, false);
        end++;
      } else if (/^<<<[ \t]*["']?[A-Za-z_]/.test(rest)) {
        const label = rest.match(/^<<<[ \t]*["']?(\w+)["']?/);
        const close = new RegExp(`\\n[ \\t]*${label[1]}\\b`).exec(source.slice(i));
        end = close ? i + close.index + close[0].length : source.length;
        blank(i + label[0].length, end, false);
      } else {
        end = i + 1;
      }
      i = Math.max(end, i + 1);
    }
    if (i < source.length) {
      code[i] = ";";
      code[i + 1] = " ";
      i += 2;
    }
  }
  return { text: text.join(""), code: code.join(""), shortTags };
}

// Splits the arguments of the call whose opening bracket is at `open`.
function callArguments(masked, open) {
  const args = [];
  let depth = 0;
  let from = open + 1;
  for (let i = open; i < masked.code.length; i++) {
    const c = masked.code[i];
    if ("([{".includes(c)) depth++;
    if (")]}".includes(c)) depth--;
    if ((c === "," && depth === 1) || depth === 0) {
      const arg = masked.text.slice(from, i).trim();
      if (arg) args.push(arg);
      from = i + 1;
    }
    if (depth === 0) break;
  }
  return args;
}

const literal = arg => {
  const match = /^(['"])((?:\\.|(?!\1)[^\\])*)\1$/s.exec(arg || "");
  return match && !(match[1] === "\"" && /\$\w|\{\$/.test(match[2])) ? match[2] : null;
};

// Classes, interfaces, and `return` of data do nothing when a file is opened directly.
function runsCodeWhenOpened(code) {
  let flat = code.replace(/#\[[^\]]*\]/g, " ");
  for (let previous = ""; previous !== flat;) {
    previous = flat;
    flat = flat.replace(/\{[^{}]*\}/g, "\u0001");
  }
  flat = flat
    .replace(/\bnamespace\s+[\w\\]+\s*(?:;|\u0001)/g, " ")
    .replace(/\b(?:use|declare)\b[^;]*;/g, " ")
    .replace(/(?:\b(?:abstract|final|readonly)\s+)*\b(?:class|interface|trait|enum)\s+\w+[^;\u0001]*\u0001/g, " ")
    .replace(/\breturn\s+(?:array\s*\([^;]*\)|\[[^;]*\])\s*;/g, " ");
  return /[^\s;]/.test(flat);
}

function headerValue(source, label) {
  const match = new RegExp(`^(?:[ \\t]*<\\?php)?[ \\t/*#@]*${label}:(.*)$`, "mi").exec(source.slice(0, 8192));
  return match ? match[1].replace(/\s*(?:\*\/|\?>).*/, "").trim() : "";
}

function normalizeLicense(value) {
  const lower = value.toLowerCase();
  const family = /agpl|affero/.test(lower) ? "agpl" : /lgpl|lesser/.test(lower) ? "lgpl" : /gpl|general public/.test(lower) ? "gpl" : null;
  if (!family) return lower.replace(/licen[sc]e|the|version|[^a-z0-9]/g, "");
  const number = (/\d/.exec(lower) || [""])[0];
  return `${family}${number}${/later|\+|newer/.test(lower) ? "+" : ""}`;
}

function parseReadme(source) {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  const name = (/^===\s*(.+?)\s*===\s*$/.exec(lines[0] || "") || [])[1] || "";
  const headers = {};
  let i = 1;
  for (; i < lines.length && !/^==/.test(lines[i]); i++) {
    const match = /^([A-Za-z][A-Za-z ]+?)\s*:\s*(.*)$/.exec(lines[i]);
    if (match) headers[match[1].toLowerCase()] = match[2].trim();
    else if (lines[i].trim() || Object.keys(headers).length) break;
  }
  while (i < lines.length && !lines[i].trim()) i++;
  const short = [];
  for (; i < lines.length && lines[i].trim() && !/^==/.test(lines[i]); i++) short.push(lines[i].trim());
  return { name, headers, short: short.join(" ") };
}

function checkPlugin({ root, wpVersion }) {
  const slug = path.basename(root);
  const { files, folders } = listFiles(root, distIgnore(root));
  const findings = [];
  const manual = [];
  const add = (level, message, where, rule) => findings.push({ level, message, where, rule });
  const read = rel => fs.readFileSync(path.join(root, rel), "utf8");

  // Main file and header
  const mains = files.filter(f => /^[^/]+\.php$/i.test(f) && headerValue(read(f), "Plugin Name"));
  if (mains.length === 0) fail(`No PHP file with a "Plugin Name" header in ${slug}. Point this at the plugin folder itself.`);
  if (mains.length > 1) add("fix", "More than one file has a `Plugin Name` header", mains.join(", "), "header");
  const main = mains.includes(`${slug}.php`) ? `${slug}.php` : mains[0];
  const source = read(main);
  const header = label => headerValue(source, label);
  for (const label of ["Description", "Version", "License"]) {
    if (!header(label)) add("fix", `Missing \`${label}\` header`, main, "header");
  }
  if (main !== `${slug}.php`) add("review", `The main file is usually named after the folder: \`${slug}.php\``, main, "header");
  if (header("Version") && !/^[a-z0-9.-]+$/i.test(header("Version"))) add("fix", "`Version` may only contain numbers, letters, periods, and hyphens", main, "header");
  if (header("Description").length >= 140) add("review", `\`Description\` has ${header("Description").length} characters; keep it under 140`, main, "header");
  if (header("License") && !GPL_COMPATIBLE.test(header("License"))) add("fix", `\`License: ${header("License")}\` is not a known GPL-compatible license`, main, "issues");
  if (header("Update URI")) add("fix", "Remove `Update URI`; the directory provides updates", main, "guidelines");
  if (header("Tested up to")) add("review", "`Tested up to` belongs only in readme.txt", main, "readme");
  for (const label of ["Plugin URI", "Author URI"]) {
    const uri = header(label);
    if (/^https?:\/\/(?:www\.)?example\.(?:com|org|net)/i.test(uri)) add("fix", `\`${label}\` is still a placeholder`, main, "header");
    else if (uri && !/^https?:\/\/\S+\.\S+$/i.test(uri)) add("fix", `\`${label}\` is not a valid URL`, main, "header");
  }
  if (/^https?:\/\/(?:[\w-]+\.)*wordpress\.org/i.test(header("Plugin URI"))) add("fix", "`Plugin URI` cannot be a WordPress.org address", main, "header");
  if (/^your name$/i.test(header("Author"))) add("fix", "`Author` is still a placeholder", main, "header");
  for (const label of ["Requires at least", "Requires PHP"]) {
    if (header(label) && !/^\d+\.\d+(?:\.\d+)?$/.test(header(label))) add("fix", `\`${label}\` must be a version number only`, main, "header");
  }
  const domain = header("Text Domain") || slug;
  if (domain !== slug) add("review", `\`Text Domain: ${domain}\` differs from the folder name \`${slug}\`; translations need the final slug`, main, "issues");

  // readme.txt
  const readmeFile = files.find(f => /^readme\.txt$/i.test(f)) || files.find(f => /^readme\.md$/i.test(f));
  let readmeText = "";
  if (!readmeFile || !/\.txt$/i.test(readmeFile)) add("fix", "There is no `readme.txt`", readmeFile || "-", "readme");
  if (readmeFile && /\.txt$/i.test(readmeFile)) {
    readmeText = read(readmeFile);
    const { name, headers, short } = parseReadme(readmeText);
    const problem = (level, message, rule = "readme") => add(level, message, readmeFile, rule);
    if (!name) problem("fix", "The first line must be `=== Plugin Name ===`");
    else if (name !== header("Plugin Name")) problem("review", `The name "${name}" differs from the plugin header "${header("Plugin Name")}"`);
    if (!headers.contributors) problem("fix", "Missing `Contributors`");
    else if (/\b(?:yourname|username)\b|userid/i.test(headers.contributors)) problem("fix", "`Contributors` is still a placeholder; use your WordPress.org username");
    const tags = (headers.tags || "").split(",").map(t => t.trim()).filter(Boolean);
    if (tags.length === 0) problem("review", "No `Tags`");
    if (tags.length > 5) problem("review", `${tags.length} tags; only the first 5 are used`);
    if (tags.includes("tag1") || /Here is a short description of the plugin/.test(readmeText)) problem("fix", "The readme still has the sample text", "issues");

    const tested = headers["tested up to"];
    if (!tested) problem("fix", "Missing `Tested up to`");
    else if (!/^\d+\.\d+(?:\.\d+)?$/.test(tested)) problem("fix", "`Tested up to` must be a version number only");
    else {
      if (tested.split(".").length > 2) problem("fix", `Use only the major version in \`Tested up to\`: ${major(tested)}`);
      if (!wpVersion) manual.push(`\`Tested up to\` is ${tested}. It must match the current WordPress release. Pass \`--wp-version\` to check it.`);
      else if (compare(tested, wpVersion) < 0) problem("fix", `\`Tested up to: ${tested}\` is older than the current WordPress ${wpVersion}; test on it, then update`);
      else if (compare(tested, wpVersion) > 0) problem("review", `\`Tested up to: ${tested}\` is newer than WordPress ${wpVersion}; only a release candidate is allowed`);
    }

    const stable = headers["stable tag"];
    if (!stable) problem("fix", "Missing `Stable tag`", "issues");
    else if (/^trunk$/i.test(stable)) problem("fix", "`Stable tag` must be a version, not `trunk`", "issues");
    else if (header("Version") && stable !== header("Version")) problem("fix", `\`Stable tag: ${stable}\` does not match \`Version: ${header("Version")}\` in ${main}`, "issues");

    if (!headers.license) problem("fix", "Missing `License`", "issues");
    else if (header("License") && normalizeLicense(headers.license) !== normalizeLicense(header("License"))) {
      problem("fix", `\`License: ${headers.license}\` differs from \`${header("License")}\` in ${main}`, "issues");
    }
    for (const label of ["Requires at least", "Requires PHP"]) {
      const value = headers[label.toLowerCase()];
      if (value && header(label) && value !== header(label)) problem("review", `\`${label}\` is ${value} here but ${header(label)} in ${main}`);
    }
    if (!short) problem("review", "No short description under the headers");
    if (short.length > 150) problem("review", `The short description has ${short.length} characters; it is cut off at 150`);
    if (Buffer.byteLength(readmeText) > 10240) problem("review", "Larger than 10 KB, which can cause errors; move old changelog entries to another file");
  }

  // Files that do not belong in the ZIP
  const leaveOut = (level, list, message, rule) => { if (list.length) add(level, message, list.join(", "), rule); };
  const topMost = list => list.filter(f => !list.some(other => f.startsWith(`${other}/`)));
  const base = f => path.posix.basename(f);
  leaveOut("fix", topMost([...folders, ...files].filter(f => base(f).startsWith("."))), "Leave hidden files and folders out of the ZIP", "pcp");
  leaveOut("fix", files.filter(f => BLOCKED_FILES.test(f)), "Archives, scripts, and binaries are not allowed", "pcp");
  leaveOut("fix", files.filter(f => CORE_LIBRARIES.test(f)), "WordPress already includes this library; use its copy", "guidelines");
  leaveOut("fix", files.filter(f => /\s/.test(f)), "File names cannot contain spaces", "pcp");
  leaveOut("review", topMost(folders.filter(f => DEV_FOLDERS.has(base(f)))), "Development folders the plugin does not need to run", "issues");
  leaveOut("review", files.filter(f => /^[^/]+\.md$/i.test(f) && !ROOT_MARKDOWN.has(f.toLowerCase())), "Unexpected Markdown files in the plugin root", "pcp");
  if (folders.includes("vendor") && !files.includes("composer.json")) add("review", "Include `composer.json` with the `vendor` folder so reviewers can see where the code comes from", "vendor", "issues");
  const minified = files.filter(f => /\.min\.(?:js|css)$/i.test(f) && !CORE_LIBRARIES.test(f) && !files.includes(f.replace(/\.min\./i, ".")));
  leaveOut("review", minified, "Minified without the source next to it; include the source or link to it in the readme", "guidelines");
  const bytes = files.reduce((sum, f) => sum + fs.statSync(path.join(root, f)).size, 0);
  if (bytes > 10 * 1024 * 1024) add("review", `${(bytes / 1048576).toFixed(1)} MB before compression; the ZIP must be under 10 MB`, "-", "faq");

  // PHP code written for this plugin
  const hosts = new Set();
  let callsOut = false;
  for (const file of files.filter(f => /\.php$/i.test(f) && !f.split("/").some(part => THIRD_PARTY.has(part)))) {
    const php = read(file);
    const masked = maskPhp(php);
    const at = index => `${file}:${php.slice(0, index).split("\n").length}`;
    const isCall = index => !/(?:->|::|\bfunction\s+&?)\s*$/.test(masked.code.slice(Math.max(0, index - 40), index));

    if (file === "uninstall.php") {
      if (!/defined\s*\(\s*['"]WP_UNINSTALL_PLUGIN['"]/.test(masked.text)) add("fix", "`uninstall.php` must stop when `WP_UNINSTALL_PLUGIN` is not defined", file, "issues");
    } else if (!/defined\s*\(\s*['"](?:ABSPATH|WPINC)['"]\s*\)/.test(masked.text) && runsCodeWhenOpened(masked.code)) {
      add("fix", "Runs code when opened directly; add `if ( ! defined( 'ABSPATH' ) ) { exit; }`", file, "issues");
    }
    if (masked.shortTags.length) add("fix", "PHP short tag; use `<?php`", at(masked.shortTags[0]), "issues");
    for (const [pattern, level, message, rule, inStrings] of CODE_RULES) {
      const match = [...(inStrings ? masked.text : masked.code).matchAll(pattern)].find(m => isCall(m.index));
      if (match) add(level, message, at(match.index), rule);
    }
    const unfiltered = /ALLOW_UNFILTERED_UPLOADS/.exec(masked.text);
    if (unfiltered) add("fix", "`ALLOW_UNFILTERED_UPLOADS` is not allowed; use the `upload_mimes` filter", at(unfiltered.index), "issues");
    const remoteTag = /<(?:script|link)\b[^>]*\b(?:src|href)=["'](?:https?:)?\/\/(?!fonts\.(?:googleapis|gstatic)\.com)[^"']+\.(?:js|css)\b/i.exec(masked.text);
    if (remoteTag) add("fix", "Loads a script or stylesheet from another server; include it in the plugin", at(remoteTag.index), "guidelines");

    for (const match of masked.code.matchAll(/\b(\w+)\s*\(/g)) {
      const name = match[1];
      if (!isCall(match.index)) continue;
      const args = () => callArguments(masked, match.index + match[0].length - 1);
      if (/^wp_(?:enqueue|register)_(?:script|style)$/.test(name)) {
        const url = literal(args()[1]);
        if (url && /^(?:https?:)?\/\//.test(url) && !/^(?:https?:)?\/\/fonts\.googleapis\.com/.test(url)) {
          add("fix", "Loads a script or stylesheet from another server; include it in the plugin", at(match.index), "guidelines");
        }
      } else if (/^wp_(?:safe_)?remote_(?:get|post|head|request)$/.test(name)) {
        callsOut = true;
        const host = /^https?:\/\/([^/]+)/.exec(literal(args()[0]) || "");
        if (host) hosts.add(host[1]);
      } else if (Object.hasOwn(GETTEXT, name)) {
        const list = args();
        const used = list[GETTEXT[name]];
        if (literal(list[0]) === null || (used && literal(used) === null)) {
          add("fix", `\`${name}()\` needs plain text, not a variable, for the string and text domain`, at(match.index), "issues");
        } else if (!used) {
          add("fix", `\`${name}()\` has no text domain; use \`'${domain}'\``, at(match.index), "issues");
        } else if (literal(used) !== domain) {
          add("fix", `\`${name}()\` uses the text domain \`${literal(used)}\`, not \`${domain}\``, at(match.index), "issues");
        }
      }
    }
  }
  if (callsOut) {
    const names = hosts.size ? ` (${[...hosts].sort().join(", ")})` : "";
    if (!/privacy/i.test(readmeText) || !/terms/i.test(readmeText)) {
      add("review", `Contacts another server${names}; name the service in the readme, say what is sent and when, and link its terms and privacy policy`, readmeFile || "-", "guidelines");
    }
    manual.push("Data is sent to another server only after the user agrees, or because the user set up that service.");
  }
  manual.push(
    "All output is escaped, all input is sanitized, and every action checks a nonce and a capability. The `wordpress-security-audit` skill checks for this.",
    "Functions, classes, options, and hooks share a unique prefix of at least 4 characters.",
    `The name and slug \`${slug}\` do not start with someone else's trademark, and the slug is free.`,
    "The plugin is complete, nothing in it is locked behind a payment, and all bundled code and images are GPL-compatible."
  );
  return { slug, findings, manual };
}

function report({ slug, findings, manual }) {
  const cell = text => String(text).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  const groups = new Map();
  for (const f of findings) {
    const key = [f.level, f.message, f.rule].join("\n");
    groups.set(key, { ...f, where: [...(groups.has(key) ? groups.get(key).where : []), f.where] });
  }
  const rows = level => [...groups.values()].filter(f => f.level === level);
  const table = list => [
    "| Problem | Where | Rule |", "| --- | --- | --- |",
    ...list.map(f => {
      const where = f.where.slice(0, 5).join(", ") + (f.where.length > 5 ? `, and ${f.where.length - 5} more` : "");
      return `| ${cell(f.message)} | ${cell(where)} | [${RULES[f.rule][0]}](${RULES[f.rule][1]}) |`;
    }), ""
  ];
  const fix = rows("fix");
  const review = rows("review");
  const verdict = fix.length ? `Not ready: ${fix.length} to fix, ${review.length} to review.`
    : review.length ? `Nothing here blocks a submission, but there ${review.length === 1 ? "is 1 thing" : `are ${review.length} things`} to review.`
      : "This check found no problems.";
  const lines = [`## WordPress.org submission check: ${slug}`, "", `**${verdict}**`, ""];
  if (fix.length) lines.push("### Fix before submitting", "", ...table(fix));
  if (review.length) lines.push("### Review", "", ...table(review));
  lines.push("### Confirm yourself", "", ...manual.map(item => `- [ ] ${item}`), "",
    "This reads files only and can miss problems. Run the official [Plugin Check](https://wordpress.org/plugins/plugin-check/) next. A person at WordPress.org makes the final decision.");
  console.log(lines.join("\n"));
  return fix.length ? 1 : 0;
}

process.exitCode = report(checkPlugin(parseArgs(process.argv.slice(2))));
