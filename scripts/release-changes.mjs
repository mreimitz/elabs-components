/**
 * Which stories changed since the last release: the data behind Storybook's own New / Modified /
 * Related marks (read by apps/docs/.storybook/main.ts, shown by release-status.ts).
 *
 *   node scripts/release-changes.mjs [repository]   prints the JSON; fails without a release to compare with
 *
 * - new       the example did not exist in that release
 * - modified  the example, or the component it documents, has different code
 * - affected  ("Related") the component directly uses a component that changed: one step, no more
 *
 * Code is compared without comments and line breaks, and only as far as the thing in question
 * reaches: an example added to a story file does not mark its neighbours.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TAG = "@elabs-ai/components-ui@";
const SCOPE = ["packages", "registry/blocks", "apps/docs/stories"];
const IS_STORY = /\.stories\.tsx?$/;
/** Files whose changes never count: nobody sees a test, and generated files follow their source. */
const IGNORED = /\.(test|generated)\.tsx?$/;

const gitIn = (root) => (args, input) =>
  execFileSync("git", args, {
    cwd: root,
    input,
    maxBuffer: 1 << 28,
    stdio: ["pipe", "pipe", "ignore"],
  });
const list = (output) => output.toString("utf8").split("\0").filter(Boolean);

/**
 * The newest release in this history that is not the exact state being shown: work after 6.4.0
 * compares with 6.4.0, and 6.4.0 itself with the published release before it. A version that was
 * prepared but never published has no tag, so it is skipped. Undefined without tags.
 */
export function baselineTag(root = REPO_ROOT) {
  const git = gitIn(root);
  const tags = (...where) =>
    git(["tag", "--list", `${TAG}*`, "--sort=-v:refname", ...where])
      .toString("utf8")
      .split("\n")
      .filter((tag) => /@\d+\.\d+\.\d+$/.test(tag));
  const untouched =
    git(["status", "--porcelain", "--untracked-files=all", "--", ...SCOPE]).length === 0;
  const shown = new Set(untouched ? tags("--points-at", "HEAD") : []);
  return tags("--merged", "HEAD").find((tag) => !shown.has(tag));
}

// ── Code, without the parts nobody sees ─────────────────────────────────────

/** The tokens of a node, so that comments and the way lines are wrapped do not count. */
function tokensOf(node, file, out = []) {
  if (ts.isJSDoc(node) || node.kind === ts.SyntaxKind.EndOfFileToken) return out;
  if (ts.isJsxText(node)) {
    const text = node.text.replace(/^\s*\n\s*|\s*\n\s*$/g, "").replace(/\s*\n\s*/g, " ");
    if (text) out.push(text);
    return out;
  }
  if (ts.isJsxExpression(node) && !node.expression) return out; // {/* a comment */}
  // Parentheses the formatter adds around JSX that no longer fits on one line.
  if (ts.isParenthesizedExpression(node) && /^Jsx/.test(ts.SyntaxKind[node.expression.kind]))
    return tokensOf(node.expression, file, out);
  const children = node.getChildren(file);
  if (children.length === 0) {
    const text = node.getText(file);
    if (text) out.push(text);
    return out;
  }
  children.forEach((child, index) => {
    const trailingComma =
      child.kind === ts.SyntaxKind.CommaToken &&
      node.kind === ts.SyntaxKind.SyntaxList &&
      index === children.length - 1;
    if (!trailingComma) tokensOf(child, file, out);
  });
  return out;
}

/** The top-level declarations of one source text: name -> its code and the names in it. */
function declarationsIn(path, text) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const found = new Map();
  const exported = [];
  const add = (name, tokens) => {
    const entry = found.get(name) ?? { code: "", uses: new Set() };
    entry.code += `${tokens.join("\u0001")}\u0002`;
    for (const token of tokens) entry.uses.add(token);
    found.set(name, entry);
  };
  for (const statement of file.statements) {
    const isExported = statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isImportDeclaration(statement)) {
      const from = statement.moduleSpecifier.text;
      const { name, namedBindings } = statement.importClause ?? {};
      if (name) add(name.text, ["default from", from]);
      if (namedBindings && ts.isNamespaceImport(namedBindings))
        add(namedBindings.name.text, ["* from", from]);
      else
        for (const item of namedBindings?.elements ?? [])
          add(item.name.text, [`${(item.propertyName ?? item.name).text} from`, from]);
    } else if (ts.isVariableStatement(statement)) {
      const tokens = tokensOf(statement, file);
      for (const { name } of statement.declarationList.declarations)
        for (const local of ts.isIdentifier(name) ? [name] : name.elements.map((e) => e.name)) {
          if (!local) continue;
          add(local.getText(file), tokens);
          if (isExported) exported.push(local.getText(file));
        }
    } else if (ts.isExportDeclaration(statement) && statement.exportClause?.elements) {
      for (const { name, propertyName } of statement.exportClause.elements) {
        if (propertyName) add(name.text, [propertyName.text]);
        exported.push(name.text);
      }
    } else if (
      ts.isExpressionStatement(statement) &&
      ts.isBinaryExpression(statement.expression) &&
      ts.isPropertyAccessExpression(statement.expression.left)
    ) {
      // `Button.displayName = …` belongs to Button.
      add(statement.expression.left.expression.getText(file), tokensOf(statement, file));
    } else if (statement.name && !ts.isModuleDeclaration(statement)) {
      add(statement.name.text, tokensOf(statement, file));
      if (isExported && ts.isFunctionDeclaration(statement)) exported.push(statement.name.text);
    } else {
      add("default", tokensOf(statement, file));
    }
  }
  return { found, exported };
}

/** Everything `name` is made of within its own file, as one comparable text. */
function codeOf({ found }, roots) {
  const seen = new Set(roots);
  for (const name of seen)
    for (const used of found.get(name)?.uses ?? []) if (found.has(used)) seen.add(used);
  return [...seen]
    .sort()
    .map((name) => `${name}=${found.get(name)?.code ?? ""}`)
    .join("\n");
}

// ── The comparison ──────────────────────────────────────────────────────────

const names = (clause) =>
  clause
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item && !item.startsWith("type "))
    .map((item) => item.split(/\s+as\s+/));

/** As Storybook's index writes it: relative to apps/docs. */
const importPath = (path) => {
  const local = relative("apps/docs", path);
  return local.startsWith("..") ? local : `./${local}`;
};

/**
 * `{ version, since, files: { "<story file>": { all, new, modified } } }`: `all` is the mark of
 * every example in the file, `new` and `modified` name the examples that have their own.
 * Throws when there is no git or no release to compare with.
 */
export function releaseChanges({ root = REPO_ROOT, since = baselineTag(root) } = {}) {
  if (!since) throw new Error("no earlier release in this git history");
  const git = gitIn(root);
  const files = new Set(
    list(git(["ls-files", "-co", "--exclude-standard", "-z", "--", ...SCOPE])).filter((path) =>
      /\.tsx?$/.test(path),
    ),
  );

  // path now -> path in the release (undefined: it did not exist), for every file that differs.
  const differs = new Map();
  const diff = list(git(["diff", "--name-status", "-M", "-z", since, "--", ...SCOPE]));
  for (let i = 0; i < diff.length; i += 2) {
    const [status, path] = [diff[i][0], diff[i + 1]];
    if (status === "R" || status === "C") differs.set(diff[++i + 1], path);
    else differs.set(path, status === "A" ? undefined : path);
  }
  for (const path of list(git(["ls-files", "-o", "--exclude-standard", "-z", "--", ...SCOPE])))
    if (!differs.has(path)) differs.set(path, undefined);
  for (const path of differs.keys())
    if (!files.has(path) || IGNORED.test(path)) differs.delete(path);

  // What those files said in the release, in one git call.
  const before = new Map();
  const known = [...differs.values()].filter(Boolean);
  const blobs = git(["cat-file", "--batch"], known.map((path) => `${since}:${path}\n`).join(""));
  let at = 0;
  for (const path of known) {
    const end = blobs.indexOf(10, at);
    const size = Number(/ blob (\d+)$/.exec(blobs.toString("utf8", at, end))?.[1]);
    if (!Number.isInteger(size)) throw new Error(`git has no ${path} at ${since}`);
    before.set(path, blobs.toString("utf8", end + 1, end + 1 + size));
    at = end + 1 + size + 1;
  }

  const memo = (compute) => {
    const cache = new Map();
    return (key) => {
      if (!cache.has(key)) cache.set(key, compute(key));
      return cache.get(key);
    };
  };
  const read = memo((path) => {
    try {
      return readFileSync(join(root, path), "utf8");
    } catch {
      return ""; // deleted, but not yet committed
    }
  });
  const now = memo((path) => declarationsIn(path, read(path)));
  const then = memo((path) => declarationsIn(path, before.get(differs.get(path)) ?? ""));
  const sameCode = (path, roots) => codeOf(now(path), roots) === codeOf(then(path), roots);

  const toFile = (base) =>
    ["", ".tsx", ".ts", "/index.ts", "/index.tsx"]
      .map((end) => normalize(base + end))
      .find((path) => files.has(path));
  const resolve = (spec, from) => {
    if (spec.startsWith(".")) return toFile(join(dirname(from), spec));
    if (spec.startsWith("@/components/")) return toFile(`registry/blocks/${spec.slice(13)}`);
    const own = /^@elabs-ai\/components-([a-z]+)(?:\/(.+))?$/.exec(spec);
    return own ? toFile(`packages/${own[1]}/src${own[2] ? `/${own[2]}` : ""}`) : undefined;
  };

  const surface = memo((path) => {
    const text = read(path);
    const pairs = (pattern) =>
      [...text.matchAll(pattern)].map((m) => ({ clause: m[1], from: m.at(-1) }));
    return {
      declared: new Set(
        [...text.matchAll(/^(?:export\s+)?(?:const|function|class)\s+(\w+)/gm)].map((m) => m[1]),
      ),
      named: pairs(/export\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g),
      stars: pairs(/export\s*\*\s*from\s*["']([^"']+)["']/g),
      imports: pairs(/import\s+(?!type\b)(?:\w+\s*,\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g),
    };
  });
  /** Where `name` is really declared, followed through the package's re-export files. */
  const declaredIn = (name, path, seen = new Set()) => {
    if (!path || seen.has(path)) return undefined;
    seen.add(path);
    const { declared, named, stars } = surface(path);
    if (declared.has(name)) return { path, name };
    for (const { clause, from } of named) {
      const hit = names(clause).find(([local, alias]) => (alias ?? local) === name);
      if (hit) return declaredIn(hit[0], resolve(from, path), seen);
    }
    for (const { from } of stars) {
      const found = declaredIn(name, resolve(from, path), seen);
      if (found) return found;
    }
    return undefined;
  };
  /** local name -> where it is declared, for the values one file imports from this repository. */
  const importsOf = memo((path) => {
    const found = new Map();
    for (const { clause, from } of surface(path).imports) {
      const target = resolve(from, path);
      for (const [name, alias] of target ? names(clause) : []) {
        const source = declaredIn(name, target);
        if (source) found.set(alias ?? name, source);
      }
    }
    return found;
  });
  const isChanged = ({ path, name }) => differs.has(path) && !sameCode(path, [name]);

  const stories = [...files].filter((path) => IS_STORY.test(path));
  const perFolder = new Map();
  for (const story of stories)
    perFolder.set(dirname(story), (perFolder.get(dirname(story)) ?? 0) + 1);

  const result = {};
  for (const story of stories) {
    const shown = importsOf(story);
    const main = [...read(story).matchAll(/\bcomponent:\s*(\w+)/g)]
      .map(([, name]) => shown.get(name))
      .find(Boolean);
    // A folder with one story file belongs to that component, its parts included. In a folder
    // many components share, a changed neighbour would mark every one of them.
    const isOwn = ({ path }) =>
      path === main?.path ||
      (dirname(path) === dirname(story) && perFolder.get(dirname(story)) === 1);
    const built = main ? [...importsOf(main.path).values()] : [];
    const own = [...shown.values(), ...built].filter(isOwn);
    const uses = (main ? built : [...shown.values()]).filter((source) => !isOwn(source));

    const all = own.some(isChanged)
      ? "modified"
      : // Blocks and templates are built from everything, so "Related" would say nothing there.
        !story.startsWith("apps/docs/") &&
          uses.some((s) => s.path.endsWith(".tsx") && /^[A-Z]/.test(s.name) && isChanged(s))
        ? "affected"
        : null;
    const added = [];
    const modified = [];
    if (differs.has(story)) {
      const known = new Set(then(story).exported);
      for (const name of now(story).exported)
        if (!known.has(name)) added.push(name);
        else if (all !== "modified" && !sameCode(story, [name, "default"])) modified.push(name);
    }
    if (all || added.length || modified.length)
      result[importPath(story)] = { all, new: added, modified };
  }
  const { version } = JSON.parse(readFileSync(join(root, "packages/cli/package.json"), "utf8"));
  return { version, since: since.slice(TAG.length), files: result };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  console.log(JSON.stringify(releaseChanges({ root: process.argv[2] })));
