// Builds the browser tests' cases, `tests/browser/cases.tsx`, from the source, into the folder
// given. They are no part of the site, so `bun run build` leaves them out.
import { rm } from "node:fs/promises";
import sass from "./sass";

const [folder] = process.argv.slice(2);
if (!folder) {
  throw new Error("Give the folder to build the cases into.");
}
await rm(folder, { recursive: true, force: true });
const result = await Bun.build({
  entrypoints: ["tests/browser/cases.html"],
  outdir: folder,
  publicPath: "/cases/",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [sass],
});
if (!result.success) {
  throw new AggregateError(result.logs, "The browser tests' cases failed to build");
}
