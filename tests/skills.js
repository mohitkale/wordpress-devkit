// Checks that every skill works in any agent that reads the Agent Skills format
// (https://agentskills.io/specification), not only inside this Claude Code plugin.
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SKILLS = path.join(ROOT, "skills");
const FIELDS = new Set(["name", "description", "license", "compatibility", "metadata", "allowed-tools"]);
const RESOURCES = ["scripts", "references", "assets"];
const CLAUDE_ONLY = [
  [/\$ARGUMENTS\b/, "$ARGUMENTS"],
  [/CLAUDE_(?:PLUGIN_ROOT|SKILL_DIR)/, "a Claude Code path variable"],
  [/(?<![\w.:/]|<!-- )\/[a-z][a-z-]*:[a-z][a-z-]*/, "a /plugin:skill command"],
  [/\b(?:Glob|Grep|AskUserQuestion|TodoWrite|WebFetch)\b|\b(?:[Uu]se|[Ww]ith|[Vv]ia) (?:the )?(?:Read|Write|Edit|Bash)\b/, "a Claude Code tool name"],
  [/(?<![\w./-])reference\//, "a file outside the skill"]
];

const names = fs.readdirSync(SKILLS).filter(n => fs.statSync(path.join(SKILLS, n)).isDirectory());
const filesIn = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const read = file => fs.readFileSync(file, "utf8");

function parse(name) {
  const [, header = "", body = ""] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(read(path.join(SKILLS, name, "SKILL.md"))) || [];
  const fields = Object.fromEntries([...header.matchAll(/^([\w-]+):\s*(.*)$/gm)].map(m => [m[1], m[2]]));
  return { header, body, fields };
}

const each = checkSkill => names.flatMap(name => checkSkill(name, parse(name)).map(problem => `${name}: ${problem}`));

const frontmatter = () => each((name, { fields }) => [
  ...Object.keys(fields).filter(f => !FIELDS.has(f)).map(f => `"${f}" is not in the Agent Skills format`),
  ...(fields.name === name ? [] : ["name must match the folder"]),
  ...(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) && name.length <= 64 ? [] : ["name breaks the format's rules"]),
  ...(fields.description && fields.description.length <= 1024 ? [] : ["description must have 1 to 1024 characters"]),
  ...((fields.compatibility || "").length <= 500 ? [] : ["compatibility is longer than 500 characters"])
]);

// Some agents show the model only the skill's name, so the name has to say what it is about.
const clearNames = subject => names.filter(n => !subject.test(n)).map(n => `${n} does not say what it works on`);

const portableText = () => each((name, { header, body }) => {
  const others = filesIn(path.join(SKILLS, name)).filter(f => /\.(?:md|js)$/.test(f) && !f.endsWith("SKILL.md")).map(read);
  return CLAUDE_ONLY.filter(([pattern], i) =>
    pattern.test(body) || (i < 3 && pattern.test(header)) || others.some(text => i < 3 && pattern.test(text))
  ).map(([, what]) => `uses ${what}`);
});

const selfContained = () => each((name, { body }) => {
  const dir = path.join(SKILLS, name);
  const promised = [...body.matchAll(/(?:<skill-folder>\/([\w./-]*\w)|`([\w./-]*\w)\/?` in this skill's folder)/g)].map(m => m[1] || m[2]);
  const mentioned = [...body.matchAll(/(?<![\w./<>-])(?:<skill-folder>\/)?((?:scripts|references|assets)\/[\w./-]*\w)/g)].map(m => m[1]);
  const bundled = RESOURCES.filter(r => fs.existsSync(path.join(dir, r)));
  return [
    // A skill without bundled files may still name a folder in the user's project, such as assets/.
    ...new Set([...promised, ...(bundled.length > 0 ? mentioned : [])].filter(f => !fs.existsSync(path.join(dir, f))).map(f => `${f} is missing`)),
    ...bundled.filter(r => !mentioned.some(f => f.startsWith(`${r}/`))).map(r => `SKILL.md never mentions ${r}/`),
    ...filesIn(dir).filter(f => f.endsWith(".js")).flatMap(f => [...read(f).matchAll(/require\("(\.[^"]+)"\)/g)]
      .filter(m => path.relative(dir, path.resolve(path.dirname(f), m[1])).startsWith(".."))
      .map(m => `${path.basename(f)} loads ${m[1]} from outside the skill`)),
    ...(/\]\(\.\.\//.test(body) ? ["links to a file outside the skill"] : [])
  ];
});

// Commands, agents, hooks and the README may use Claude Code names, but those must exist.
function claudeCommands(plugin) {
  const known = new Set([...names, ...fs.readdirSync(path.join(ROOT, "commands")).map(f => path.basename(f, ".md"))]);
  return [path.join(ROOT, "README.md"), ...["agents", "commands", "hooks"].flatMap(d => filesIn(path.join(ROOT, d)))].flatMap(f => [
    ...[...read(f).matchAll(new RegExp(`/${plugin}:([a-z-]+)`, "g"))].filter(m => !known.has(m[1])).map(m => `${path.basename(f)}: /${plugin}:${m[1]} does not exist`),
    ...[...read(f).matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]*\w)/g)].filter(m => !fs.existsSync(path.join(ROOT, m[1]))).map(m => `${path.basename(f)}: ${m[1]} is missing`)
  ]);
}

function manifests() {
  const portable = JSON.parse(read(path.join(ROOT, "plugin.json")));
  const claude = JSON.parse(read(path.join(ROOT, ".claude-plugin", "plugin.json")));
  return ["name", "version", "description", "license", "repository"].filter(k => portable[k] !== claude[k])
    .map(k => `plugin.json and .claude-plugin/plugin.json have a different ${k}`);
}

// Copies one skill on its own, the way a skills installer does. Returns the copy.
function copyAlone(name) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "skill-")), name);
  fs.cpSync(path.join(SKILLS, name), dir, { recursive: true });
  process.on("exit", () => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));
  return dir;
}

module.exports = {
  copyAlone,
  checks: ({ plugin, subject }) => [
    ["skills use only standard frontmatter", frontmatter()],
    ["skill names say what they work on", clearNames(subject)],
    ["skills have no Claude-only text", portableText()],
    ["skills include every file they need", selfContained()],
    ["Claude Code commands and paths exist", claudeCommands(plugin)],
    ["both plugin manifests agree", manifests()]
  ]
};
