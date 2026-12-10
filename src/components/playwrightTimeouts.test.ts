import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * vc51 QA: the mapPan file sat for over 10 minutes. Every Playwright case and
 * hook needs its own cap, so one stuck browser call fails that case and the
 * file moves on. The runner gives each file (and each mapPan group) a
 * wall-clock cap too, and it runs mapRound15/16.
 */
const DIR = "src/components";
const files = readdirSync(DIR).filter((name) => name.endsWith(".playwright.test.ts"));

/** Numeric constants declared at the top of a file, e.g. MAP_TEST_MS = 60_000. */
function constants(source: ts.SourceFile): Record<string, number> {
  const found: Record<string, number> = {};
  const evaluate = (node: ts.Expression): number | null => {
    if (ts.isNumericLiteral(node)) return Number(node.text.replace(/_/g, ""));
    if (ts.isIdentifier(node)) return found[node.text] ?? null;
    if (ts.isParenthesizedExpression(node)) return evaluate(node.expression);
    if (ts.isBinaryExpression(node)) {
      const left = evaluate(node.left);
      const right = evaluate(node.right);
      if (left == null || right == null) return null;
      if (node.operatorToken.kind === ts.SyntaxKind.AsteriskToken) return left * right;
      if (node.operatorToken.kind === ts.SyntaxKind.PlusToken) return left + right;
    }
    return null;
  };
  source.statements.forEach((statement) => {
    if (!ts.isVariableStatement(statement)) return;
    statement.declarationList.declarations.forEach((declaration) => {
      if (ts.isIdentifier(declaration.name) && declaration.initializer) {
        const value = evaluate(declaration.initializer);
        if (value != null) found[declaration.name.text] = value;
      }
    });
  });
  return found;
}

function cases(file: string) {
  const text = readFileSync(join(DIR, file), "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const values = constants(source);
  const out: { kind: string; name: string; timeout: number | null }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const kind = node.expression.text;
      if (kind === "it" || kind === "beforeAll" || kind === "afterAll") {
        const index = kind === "it" ? 2 : 1;
        const arg = node.arguments[index];
        let timeout: number | null = null;
        if (arg && ts.isNumericLiteral(arg)) timeout = Number(arg.text.replace(/_/g, ""));
        else if (arg && ts.isIdentifier(arg)) timeout = values[arg.text] ?? null;
        else if (arg && ts.isBinaryExpression(arg)) {
          const left = ts.isIdentifier(arg.left) ? values[arg.left.text] : Number((arg.left as ts.NumericLiteral).text);
          const right = ts.isIdentifier(arg.right) ? values[arg.right.text] : Number((arg.right as ts.NumericLiteral).text);
          if (arg.operatorToken.kind === ts.SyntaxKind.AsteriskToken) timeout = left * right;
        }
        const first = node.arguments[0];
        out.push({ kind, name: first && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)) ? first.text : first ? first.getText(source) : kind, timeout });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

describe("Playwright files can't hang", () => {
  it("covers every Playwright file", () => {
    expect(files.sort()).toEqual([
      "addPlantPin.real.playwright.test.ts",
      "centerGap.playwright.test.ts",
      "fieldMoveLayout.playwright.test.ts",
      "mapPan.playwright.test.ts",
      "mapRound15.playwright.test.ts",
      "mapRound16.playwright.test.ts",
      "pinGroupTap.playwright.test.ts",
      "tileStall.playwright.test.ts",
      "vc55Recovery.playwright.test.ts",
      "vc56MovePanel.playwright.test.ts",
      "vc56Paint.playwright.test.ts",
    ]);
  });

  for (const file of files) {
    it(`${file}: every case and hook has its own timeout of at most 7 minutes`, () => {
      const missing = cases(file).filter((entry) => !(entry.timeout && entry.timeout > 0 && entry.timeout <= 420_000));
      expect(missing).toEqual([]);
    });
  }

  it("the runner caps every file, splits mapPan into two groups, and runs mapRound15 and mapRound16", () => {
    const runner = readFileSync("scripts/run-playwright.sh", "utf8");
    for (const file of files) expect(runner).toContain(`src/components/${file}`);
    expect(runner).toContain("timeout --kill-after=20");
    expect(runner).toMatch(/run mapRound15 +\d+ +src\/components\/mapRound15\.playwright\.test\.ts/);
    expect(runner).toMatch(/run mapRound16 +\d+ +src\/components\/mapRound16\.playwright\.test\.ts/);
    expect(runner).toContain("run mapPan-pans");
    expect(runner).toContain("run mapPan-framing");
  });

  it("mapPan's whole-file guard doesn't close the browser under a normal full run", () => {
    const text = readFileSync(join(DIR, "mapPan.playwright.test.ts"), "utf8");
    const values = constants(ts.createSourceFile("mapPan", text, ts.ScriptTarget.Latest, true));
    const total = cases("mapPan.playwright.test.ts").filter((entry) => entry.kind === "it").reduce((sum, entry) => sum + (entry.timeout ?? 0), 0);
    // vc51: the 12-minute guard closed the browser in the middle of the last framing case.
    expect(values.MAP_SUITE_MS).toBeGreaterThanOrEqual(25 * 60_000);
    expect(total).toBeGreaterThan(0);
  });
});
