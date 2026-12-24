import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { casesFolder } from "./fixtures";

/**
 * Playwright's global setup, which builds the cases before the tests run. Only one run goes at a
 * time on the machine, by the lock in `lock.ts`, so every run can use the one folder.
 */
export default function buildCases() {
  // A build that fails throws with everything it wrote.
  execFileSync("bun", ["scripts/build-cases.ts", casesFolder], {
    cwd: resolve(import.meta.dirname, "../.."),
    stdio: "pipe",
  });
}
