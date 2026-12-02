// Checks that the site's image is built and served with the Bun that the checks run with.
import { expect, test } from "bun:test";

// The checks, CI and the release take Bun from mise.lock. The image takes it from Docker Hub, by
// the tag in each FROM line. Updating Bun with mise leaves those tags alone, so the image can fall
// behind.

/** The part of mise.lock that names the Bun it pins, from the one Bun that mise.toml asks for. */
type MiseLock = { tools: { bun: [{ version: string }] } };

/** What to change in each FROM line that takes Bun's image at a version other than `version`. */
function staleImages(dockerfile: string, version: string): string[] {
  const images = dockerfile.split("\n").flatMap((text, index) => {
    const tag = /^\s*FROM\s+(?:--\S+\s+)*oven\/bun:(?<tag>[^\s@]+)/iu.exec(text)?.groups?.tag;
    return tag ? [{ line: index + 1, tag }] : [];
  });
  if (images.length === 0) {
    return ["The Dockerfile takes no oven/bun image. Change this check to read the Bun it takes."];
  }
  return images.flatMap(({ line, tag }) => {
    // A tag is a version, then any variant, such as 1.4.5-distroless.
    const wanted = tag.replace(/^[^-]*/u, version);
    return tag === wanted
      ? []
      : [
          `Dockerfile line ${line} takes oven/bun:${tag}. Change it to oven/bun:${wanted}, the Bun that mise.lock pins.`,
        ];
  });
}

test("the site's image takes Bun at the version mise.lock pins, in every FROM line", async () => {
  const lock = Bun.TOML.parse(await Bun.file("mise.lock").text()) as MiseLock;
  const { version } = lock.tools.bun[0];
  expect(staleImages(await Bun.file("Dockerfile").text(), version)).toEqual([]);

  // A FROM line at another version is found, and the tag it should take keeps its variant.
  const stale = [
    "# syntax=docker/dockerfile:1",
    "FROM oven/bun:1.0.0 AS build",
    "RUN bun run build",
    "FROM --platform=linux/amd64 oven/bun:1.0.0-distroless",
    "FROM oven/bun:1.0.1-distroless",
  ].join("\n");
  expect(staleImages(stale, "1.0.1")).toEqual([
    "Dockerfile line 2 takes oven/bun:1.0.0. Change it to oven/bun:1.0.1, the Bun that mise.lock pins.",
    "Dockerfile line 4 takes oven/bun:1.0.0-distroless. Change it to oven/bun:1.0.1-distroless, the Bun that mise.lock pins.",
  ]);
  // A Dockerfile whose Bun the check cannot find fails, instead of passing on nothing.
  expect(staleImages("FROM node:24\n", "1.0.1")).toHaveLength(1);
});
