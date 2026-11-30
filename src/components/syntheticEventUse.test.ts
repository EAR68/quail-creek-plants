import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * VC51-01: RN releases a synthetic event when its handler returns. Reading
 * event.nativeEvent inside a state updater, a timer, a promise callback or after
 * an await crashes ("Cannot read property 'layout' of null"). Read values first.
 */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__fixtures__" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.|\.playwright\./.test(name) ? [path] : [];
  });
}

/** The text of a call's parenthesised argument list starting at `open`. */
function argumentsAt(text: string, open: number): string {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") {
      depth -= 1;
      if (depth === 0) return text.slice(open, index + 1);
    }
  }
  return text.slice(open);
}

describe("VC51-01 synthetic events", () => {
  it("no state updater, timer, promise callback or async handler reads event.nativeEvent late", () => {
    const late: string[] = [];
    const deferred = /\b(set[A-Z]\w*\(\s*\(?\s*\w*\s*\)?\s*=>|setTimeout\(|requestAnimationFrame\(|InteractionManager\.runAfterInteractions\(|\.then\(|queueMicrotask\()/g;
    for (const file of sources("src")) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(deferred)) {
        const open = text.indexOf("(", match.index);
        const body = argumentsAt(text, open);
        if (/\bnativeEvent\b/.test(body)) late.push(`${file}:${text.slice(0, match.index).split("\n").length}`);
      }
      for (const match of text.matchAll(/async\s*\(\s*(e|event)\b[^)]*\)\s*=>\s*\{/g)) {
        const after = text.slice(match.index, match.index + 2000);
        const firstAwait = after.indexOf("await ");
        if (firstAwait >= 0 && /\bnativeEvent\b/.test(after.slice(firstAwait, after.indexOf("\n}", firstAwait)))) {
          late.push(`${file}:${text.slice(0, match.index).split("\n").length} (after await)`);
        }
      }
    }
    expect(late).toEqual([]);
  });
});
