// Fails the build when the Studio shows text that cannot be translated, or when a
// translation call is written in a way WordPress cannot read from the built file.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DOMAIN = "vastcr";
/** Brand names, and samples that are the same in every language. */
const ALLOWED = new Set(["VAST", "CR", "VASTCR", "MB", "you@example.com", "my-page"]);
/** JSX attributes and object keys that hold text people read. */
const ATTRS = /^(title|aria-label|label|placeholder|alt|hint|lead|noun)$/;
const KEYS = /^(title|label|hint|desc|text|message|error|confirmLabel|cancelLabel)$/;
const CALLS = { __: 2, _x: 3, _n: 4 };

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts") ? [join(dir, e.name)] : []));
const problems = [];

/** Words, not a symbol, unit, URL, token or identifier such as "easeOut". */
const isText = (s) => {
  const t = s.trim();
  return /\p{L}{2}/u.test(t) && !ALLOWED.has(t) && !/^(https?:|[#/.])/.test(t) && (/^\P{L}*\p{Lu}/u.test(t) || /\s/.test(t));
};
const isLiteral = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);

/**
 * The text an expression can evaluate to: both sides of ?:, the right of && and both of ?? and ||.
 * `lowercase` also takes single lowercase words: on screen those are text, elsewhere they are ids.
 */
function texts(n, lowercase = false) {
  if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) return texts(n.expression, lowercase);
  if (ts.isConditionalExpression(n)) return [...texts(n.whenTrue, lowercase), ...texts(n.whenFalse, lowercase)];
  if (ts.isBinaryExpression(n)) {
    const op = n.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return texts(n.right, lowercase);
    if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.PlusToken) return [...texts(n.left, lowercase), ...texts(n.right, lowercase)];
  }
  if (isLiteral(n)) return isText(n.text) || (lowercase && /\p{L}{2}/u.test(n.text) && !ALLOWED.has(n.text.trim())) ? [n] : [];
  // A template with words in its fixed parts ("Remove ${name}"), not just separators or units.
  if (ts.isTemplateExpression(n)) return /\p{L}{3}/u.test([n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" ")) ? [n] : [];
  return [];
}

function check(file, uiText) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const report = (node, why) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart());
    problems.push(`${relative(ROOT, file)}:${line + 1}  ${why}: ${node.getText().trim().replace(/\s+/g, " ").slice(0, 90)}`);
  };
  const untranslated = (expr, lowercase) => texts(expr, lowercase).forEach((t) => report(t, "not translatable"));
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      const size = CALLS[n.expression.text];
      if (size) {
        const last = n.arguments[size - 1];
        if (!last || !isLiteral(last) || last.text !== DOMAIN) report(n, `text domain must be "${DOMAIN}"`);
        n.arguments.slice(0, size - 1).forEach((a, i) => {
          if (!(n.expression.text === "_n" && i === 2) && !isLiteral(a)) report(a, "must be a plain string");
        });
      }
    }
    if (uiText) {
      if (ts.isJsxText(n) && /\p{L}{2}/u.test(n.text) && !ALLOWED.has(n.text.trim().replace(/^\W+/, ""))) report(n, "not translatable");
      if (ts.isJsxExpression(n) && n.expression && !ts.isJsxAttribute(n.parent)) untranslated(n.expression, true);
      if (ts.isJsxAttribute(n) && n.initializer && ATTRS.test(n.name.getText())) {
        if (isLiteral(n.initializer)) untranslated(n.initializer);
        else if (ts.isJsxExpression(n.initializer) && n.initializer.expression) untranslated(n.initializer.expression);
      }
      if (ts.isPropertyAssignment(n) && KEYS.test(n.name.getText())) untranslated(n.initializer);
      if (ts.isCallExpression(n) && /(^|\.)notify$/.test(n.expression.getText()) && n.arguments[1]) untranslated(n.arguments[1]);
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
}

files(join(ROOT, "src/studio")).forEach((f) => check(f, true));
files(join(ROOT, "packages/engine/src")).forEach((f) => check(f, false));

if (problems.length) {
  console.error(`Translation check: ${problems.length} problem(s).\n${problems.join("\n")}\nSee "Translations" in README.md.`);
  process.exit(1);
}
console.log("Translation check: every Studio label is translatable.");
