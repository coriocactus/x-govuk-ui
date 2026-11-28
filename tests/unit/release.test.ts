import { expect, test } from "bun:test";
import { notes, parse, SECTIONS, stamp } from "../../scripts/changelog";
import { floorOf, PEERS } from "../../scripts/peers";
import { isPatch, releaseManifest, stalePeers } from "../../scripts/release";
import { packages } from "../../scripts/stage";

test("a release sets every package to its version, public, with core as a peer at the same", async () => {
  for (const directory of packages) {
    const manifest = await Bun.file(`${directory}/package.json`).text();
    const released = JSON.parse(releaseManifest(manifest, "2.3.4"));
    expect(released.version).toBe("2.3.4");
    expect(released.private).toBeUndefined();
    if (released.peerDependencies?.["x-govuk-ui"]) {
      expect(released.peerDependencies["x-govuk-ui"]).toBe("2.3.4");
    }
    if (released.devDependencies?.["x-govuk-ui"]) {
      expect(released.devDependencies["x-govuk-ui"]).toBe("workspace:*");
    }
  }
});

test("each extension takes core at exactly core's version", async () => {
  const { version } = await Bun.file("packages/core/package.json").json();
  for (const directory of packages.filter((path) => path.startsWith("packages/"))) {
    const manifest = await Bun.file(`${directory}/package.json`).json();
    expect(manifest.version).toBe(version);
    if (manifest.peerDependencies?.["x-govuk-ui"]) {
      expect(manifest.peerDependencies["x-govuk-ui"]).toBe(version);
    }
  }
  // bun.lock's copy of each package agrees, and a copy left at another version is found.
  const lock = await Bun.file("bun.lock").text();
  expect(stalePeers(lock, version)).toEqual([]);
  expect(stalePeers(lock, "0.0.1")).toEqual([
    "@x-govuk-ui/belsize",
    "@x-govuk-ui/jorjorwel",
    "@x-govuk-ui/memetics",
  ]);
});

test("each package takes Base UI and Motion at core's range, whose lowest version every check tests", async () => {
  const { devDependencies: tested } = await Bun.file("package.json").json();
  const core = await Bun.file("packages/core/package.json").json();
  const found: string[] = [];
  // The lowest version a service may have is the one the repository pins, so every check runs
  // with it. The Peers workflow tests the newest.
  for (const name of PEERS) {
    const range: string = core.peerDependencies[name];
    const tests = floorOf(range) === tested[name] && Bun.semver.satisfies(tested[name], range);
    found.push(`core's range ${name}@${tests}`);
  }
  for (const directory of packages) {
    const manifest = await Bun.file(`${directory}/package.json`).json();
    for (const field of ["dependencies", "peerDependencies", "devDependencies"]) {
      for (const name of PEERS) {
        const version = manifest[field]?.[name];
        const wanted = field === "peerDependencies" ? core.peerDependencies[name] : tested[name];
        if (version) {
          found.push(`${directory} ${field} ${name}@${version === wanted}`);
        }
      }
    }
  }
  expect(found.filter((entry) => entry.endsWith("@false"))).toEqual([]);
  // Core takes Base UI and Motion as peers, so a service that uses them has one copy of each,
  // whose contexts the library's parts and its own share.
  for (const name of PEERS) {
    expect(core.dependencies[name]).toBeUndefined();
  }
  // A range's lowest version is read from a range that starts with one.
  expect(
    ["~1.8.0", "^14.0.0", "~1.8.0 || ~1.9.0", ">=1.8.0 <1.10.0", "1.8.0", ">1.8.0"].map(floorOf),
  ).toEqual(["1.8.0", "14.0.0", "1.8.0", "1.8.0", undefined, undefined]);
});

test("each package keeps a changelog that ships with it, with a section for its version", async () => {
  for (const directory of packages) {
    const manifest = await Bun.file(`${directory}/package.json`).json();
    expect(manifest.files).toContain("CHANGELOG.md");
    const text = await Bun.file(`${directory}/CHANGELOG.md`).text();
    expect(text.startsWith("# Changelog\n")).toBe(true);
    const versions = parse(text);
    expect(versions[0]?.heading).toBe("[Unreleased]");
    const released = versions
      .slice(1)
      .map(
        (version) =>
          /^\[(?<version>.+)\] - \d{4}-\d{2}-\d{2}$/u.exec(version.heading)?.groups?.version,
      );
    expect(released).not.toContain(undefined);
    expect(released[0]).toBe(manifest.version);
    // Newest first.
    const ordered = [...(released as string[])].sort((a, b) => Bun.semver.order(b, a));
    expect(released).toEqual(ordered);
    // Only the sections the changelogs agree on.
    for (const version of versions) {
      for (const section of version.sections.keys()) {
        expect(SECTIONS).toContain(section);
      }
    }
  }
});

test("each package's README, which npm shows as its page, links to every other package's page", async () => {
  const names: string[] = await Promise.all(
    packages.map(async (directory) => (await Bun.file(`${directory}/package.json`).json()).name),
  );
  const readmes = [
    ...packages.map((directory, index) => ({ path: `${directory}/README.md`, own: names[index] })),
    // The repository's README, which GitHub shows, links all five.
    { path: "README.md", own: undefined },
  ];
  const missing: string[] = [];
  const unknown: string[] = [];
  for (const { path, own } of readmes) {
    const text = await Bun.file(path).text();
    for (const name of names) {
      if (name !== own && !text.includes(`](https://www.npmjs.com/package/${name})`)) {
        missing.push(`${path} → ${name}`);
      }
    }
    // A link to a package that is not one of the five, such as a renamed one, leads nowhere.
    for (const { groups } of text.matchAll(/npmjs\.com\/package\/(?<name>[^\s)]+)/gu)) {
      const name = groups?.name ?? "";
      if (/^(?:@x-govuk-ui\/|x-govuk-ui)/u.test(name) && !names.includes(name)) {
        unknown.push(`${path} → ${name}`);
      }
    }
  }
  expect(missing).toEqual([]);
  expect(unknown).toEqual([]);
});

test("a release stamps the unreleased entries with its version, and leaves the next ones empty", async () => {
  const text =
    "# Changelog\n\n## [Unreleased]\n\n### Fixed\n\n- Fixed a thing.\n\n## [0.2.0] - 2026-10-09\n\nFirst release.\n";
  const stamped = stamp(text, "0.2.1", "2026-10-10");
  expect(stamped).toBe(
    "# Changelog\n\n## [Unreleased]\n\n## [0.2.1] - 2026-10-10\n\n### Fixed\n\n- Fixed a thing.\n\n## [0.2.0] - 2026-10-09\n\nFirst release.\n",
  );
  // A package with nothing of its own still gets its version.
  expect(stamp(stamped, "0.2.2", "2026-10-11")).toContain(
    "## [0.2.2] - 2026-10-11\n\nNo changes of its own.\n\n## [0.2.1]",
  );
  // The GitHub release's notes are each package's entries for the version.
  expect(await notes("0.2.0")).toContain(
    "## x-govuk-ui\n\n### Changed\n\n- Changed the package's description on npm.",
  );
});

test("only a minor or major version may break a service", () => {
  expect(isPatch("0.2.0", "0.2.1")).toBe(true);
  expect(isPatch("0.2.0", "0.3.0")).toBe(false);
  expect(isPatch("0.2.1", "1.0.0")).toBe(false);
});
