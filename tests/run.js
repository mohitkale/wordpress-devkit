#!/usr/bin/env node
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const HOOK = path.join(__dirname, "..", "hooks", "session-start.js");
const POST_HOOK = path.join(__dirname, "..", "hooks", "post-tool-use.js");
const FIXTURES = path.join(__dirname, "fixtures");
const skills = require("./skills.js");

const names = fs.readdirSync(FIXTURES).filter(n => {
  const fixture = path.join(FIXTURES, n);
  return fs.statSync(fixture).isDirectory() && fs.existsSync(path.join(fixture, ".expected-context"));
});

let pass = 0, fail = 0;
for (const name of names) {
  const cwd = path.join(FIXTURES, name);
  const expPath = path.join(cwd, ".expected-context");
  const expected = fs.existsSync(expPath) ? fs.readFileSync(expPath, "utf8").trim() : null;

  let out = "";
  try {
    out = execSync(`node "${HOOK}"`, { cwd, encoding: "utf8" });
  } catch (e) {
    console.log(`FAIL ${name}: hook crashed: ${e.message}`);
    fail++;
    continue;
  }

  const trimmed = out.trim();

  if (expected === "none") {
    if (trimmed === "") {
      console.log(`PASS ${name} (silent)`);
      pass++;
    } else {
      console.log(`FAIL ${name}: expected silent, got: ${trimmed.slice(0, 80)}`);
      fail++;
    }
    continue;
  }

  if (trimmed === "") {
    console.log(`FAIL ${name}: hook was silent but expected context`);
    fail++;
    continue;
  }

  try {
    const parsed = JSON.parse(trimmed);
    const ctx = parsed.hookSpecificOutput && parsed.hookSpecificOutput.additionalContext;
    if (!ctx) {
      console.log(`FAIL ${name}: missing additionalContext`);
      fail++;
      continue;
    }
    if (expected && !ctx.includes(expected)) {
      console.log(`FAIL ${name}: expected context to contain "${expected}"`);
      console.log(`  actual: ${ctx.slice(0, 160)}`);
      fail++;
      continue;
    }
    console.log(`PASS ${name}`);
    pass++;
  } catch (e) {
    console.log(`FAIL ${name}: invalid JSON: ${e.message}`);
    fail++;
  }
}

const postCases = [
  {
    name: "post-hook search-replace dry run",
    input: { tool_name: "Bash", tool_input: { command: "wp search-replace old new --dry-run" } },
    expected: "Dry-run complete"
  },
  {
    name: "post-hook plugin activation",
    input: { tool_name: "Bash", tool_input: { command: "wp plugin activate acme-forms" } },
    expected: "Plugin state changed"
  },
  {
    name: "post-hook ignores non-Bash tools",
    input: { tool_name: "Read", tool_input: { file_path: "wp-config.php" } },
    expected: null
  }
];

for (const testCase of postCases) {
  const result = require("child_process").spawnSync("node", [POST_HOOK], {
    input: JSON.stringify(testCase.input),
    encoding: "utf8"
  });
  const output = result.stdout.trim();
  if (result.status !== 0 || (testCase.expected && !output.includes(testCase.expected)) || (!testCase.expected && output)) {
    console.log(`FAIL ${testCase.name}`);
    fail++;
  } else {
    console.log(`PASS ${testCase.name}`);
    pass++;
  }
}

const ROOT = path.join(__dirname, "..");
// Runs from a copy of the skill folder alone, as it would in another agent.
const CHECK = path.join(skills.copyAlone("wordpress-submission-check"), "scripts", "submission-check.js");
const SUBMISSIONS = path.join(__dirname, "submission-fixtures");
const runCheck = args => {
  const result = require("child_process").spawnSync("node", [CHECK, ...args], { encoding: "utf8" });
  return { status: result.status, output: result.stdout + result.stderr };
};

// The first expected line is the exit code. A line that starts with "!" must not appear.
for (const name of fs.readdirSync(SUBMISSIONS)) {
  const dir = path.join(SUBMISSIONS, name);
  const plugin = fs.readdirSync(dir).find(n => !n.startsWith("."));
  const argsFile = path.join(dir, ".args");
  const extra = fs.existsSync(argsFile) ? fs.readFileSync(argsFile, "utf8").trim().split(/\s+/) : [];
  const [exit, ...lines] = fs.readFileSync(path.join(dir, ".expected-output"), "utf8").trim().split("\n");
  const { status, output } = runCheck([path.join(dir, plugin), ...extra]);
  const problems = [
    ...(exit === `exit ${status}` ? [] : [`expected ${exit}, got exit ${status}`]),
    ...lines.filter(l => !l.startsWith("!") && !output.includes(l)).map(l => `missing "${l}"`),
    ...lines.filter(l => l.startsWith("!") && output.includes(l.slice(1))).map(l => `should not contain "${l.slice(1)}"`)
  ];
  if (problems.length === 0) {
    console.log(`PASS submission-check ${name}`);
    pass++;
  } else {
    console.log(`FAIL submission-check ${name}: ${problems.join("; ")}\n${output}`);
    fail++;
  }
}

const read = rel => fs.readFileSync(path.join(ROOT, rel), "utf8");
const filesIn = dir => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const shipped = ["agents", "commands", "hooks", "skills"].flatMap(filesIn);

function check(name, problems) {
  if (problems.length === 0) {
    console.log(`PASS advice ${name}`);
    pass++;
  } else {
    console.log(`FAIL advice ${name}: ${problems.join("; ")}`);
    fail++;
  }
}

const values = (files, pattern) => new Set(files.flatMap(f => [...read(f).matchAll(pattern)].map(m => m[1])));

const scriptPins = values(shipped, /@wordpress\/scripts@(\d[\d.]*\d)/g);
check("@wordpress/scripts is pinned to one version",
  scriptPins.size === 1 ? [] : [`found ${[...scriptPins].join(", ") || "none"}`]);

const phpFloors = values(shipped, /Requires PHP:\s*(\d+\.\d+)/g);
check("scaffolds agree on Requires PHP",
  phpFloors.size === 1 ? [] : [`found ${[...phpFloors].join(", ") || "none"}`]);

const retired = [
  [/--webpack-src-dir/, "use --source-path"],
  [/^\s*load_plugin_textdomain\(/m, "WordPress loads translations itself"],
  [/^wp eval .*opcache_reset/m, "WP-CLI cannot reset the web server's opcache"],
  [/use `maybe_unserialize/, "maybe_unserialize is unsafe for user data"],
  [/wp_verify_nonce\(\s*(?:sanitize_key\()?\s*\$_POST/, "unslash and sanitize the nonce first"]
];
check("examples avoid retired or unsafe advice", shipped.flatMap(f =>
  retired.filter(([pattern]) => pattern.test(read(f))).map(([, fix]) => `${f}: ${fix}`)));

const readme = (read("skills/wordpress-plugin-scaffold/SKILL.md").match(/```(?:text|txt)?\n(=== [\s\S]*?)```/) || [])[1] || "";
check("scaffolded readme.txt has the headers WordPress.org needs",
  ["Contributors", "Tags", "Requires at least", "Tested up to", "Requires PHP", "Stable tag", "License"]
    .filter(h => !new RegExp(`^${h}:`, "m").test(readme)).map(h => `missing ${h}`));

// Write the scaffold's own templates to disk and check them. Only placeholders may be left to fix.
const scaffoldDir = fs.mkdtempSync(path.join(require("os").tmpdir(), "wordpress-devkit-"));
try {
  const target = path.join(scaffoldDir, "acme-forms");
  const templates = [...read("skills/wordpress-plugin-scaffold/SKILL.md").matchAll(/^### (\S+\.(?:php|txt))\n\n```\w*\n([\s\S]*?)^```/gm)];
  for (const [, file, content] of templates) {
    fs.mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
    fs.writeFileSync(path.join(target, file), content);
  }
  const { output } = runCheck([target, "--wp-version", "7.2"]);
  const rows = output.split("\n").filter(l => /^\| (?!Problem|---)/.test(l));
  check("scaffolded plugin only needs its placeholders replaced", [
    ...(templates.length === 4 ? [] : [`found ${templates.length} templates`]),
    ...rows.filter(l => !l.includes("still a placeholder"))
  ]);
} finally {
  fs.rmSync(scaffoldDir, { recursive: true });
}

for (const [name, problems] of skills.checks({ plugin: "wordpress-devkit", subject: /wordpress|wp|gutenberg/ })) check(name, problems);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
