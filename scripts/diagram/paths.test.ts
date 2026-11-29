import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  checkedVersion,
  inside,
  isInside,
  readLimited,
  versionFolderIn,
  writeInside,
} from "./paths.ts";

/** A version folder and a folder beside it, in a fresh temporary directory. */
async function setup() {
  const base = await mkdtemp(join(tmpdir(), "diagram-paths-"));
  const diagrams = join(base, "f13-diagram");
  const folder = join(diagrams, "v2");
  const outside = join(base, "outside");

  await mkdir(join(folder, "references"), { recursive: true });
  await mkdir(join(folder, "svg"), { recursive: true });
  await mkdir(outside);
  await writeFile(join(outside, "secret.png"), "not yours");

  return { base, diagrams, folder, outside };
}

test("a version is v and a number; anything else never becomes a path", () => {
  for (const good of ["v1", "v2", "v10"]) assert.equal(checkedVersion(good), good);

  for (const bad of [
    "",
    "..",
    "../v2",
    "v2/..",
    "/etc",
    "v2/../../x",
    "V2",
    "v",
    "v2 ",
    "playground",
  ]) {
    assert.throws(() => checkedVersion(bad), /not like v2/, bad);
  }
});

test("inside by text: a name starting with two dots is inside, .. and its children are not", () => {
  assert.equal(isInside("/a/b", "/a/b/c"), true);
  assert.equal(isInside("/a/b", "/a/b/..foo"), true);
  assert.equal(isInside("/a/b", "/a/b"), false);
  assert.equal(isInside("/a/b", "/a"), false);
  assert.equal(isInside("/a/b", "/a/bc"), false);
  assert.equal(isInside("/a/b", "/a/b/../c"), false);
});

test("a reference outside the folder is refused, by text and through a symlink", async () => {
  const { folder, outside } = await setup();

  await assert.rejects(inside(folder, "../outside/secret.png"), /is outside/);
  await assert.rejects(inside(folder, join(outside, "secret.png")), /is outside/);

  await symlink(join(outside, "secret.png"), join(folder, "references", "linked.png"));
  await assert.rejects(inside(folder, "references/linked.png"), /leads outside/);

  // A link to a folder outside, with a file under it.
  await symlink(outside, join(folder, "references", "away"));
  await assert.rejects(inside(folder, "references/away/secret.png"), /leads outside/);
});

test("a symlink that stays inside the folder is fine", async () => {
  const { folder } = await setup();

  await writeFile(join(folder, "references", "body.png"), "png");
  await symlink(join(folder, "references", "body.png"), join(folder, "references", "alias.png"));
  assert.equal(
    await inside(folder, "references/alias.png"),
    join(folder, "references", "alias.png"),
  );
});

test("an output file or folder that links outside is refused, and nothing is written there", async () => {
  const { folder, outside } = await setup();

  await symlink(join(outside, "secret.png"), join(folder, "svg", "skeleton.svg"));
  await assert.rejects(writeInside(folder, "svg/skeleton.svg", "<svg/>"), /leads outside/);
  assert.equal(await readFile(join(outside, "secret.png"), "utf8"), "not yours");

  await symlink(outside, join(folder, "photo"));
  await assert.rejects(writeInside(folder, "photo/skeleton.webp", "x"), /leads outside/);

  // A new file in a new folder is fine.
  await writeInside(folder, "figures/knee.svg", "<svg/>");
  assert.equal(await readFile(join(folder, "figures", "knee.svg"), "utf8"), "<svg/>");
});

test("a version folder that is a symlink out of f13-diagram is refused", async () => {
  const { diagrams, outside } = await setup();

  await symlink(outside, join(diagrams, "v7"));
  await assert.rejects(versionFolderIn(diagrams, "v7"), /leads outside/);
  await assert.rejects(versionFolderIn(diagrams, "../outside"), /not like v2/);
  assert.equal(await versionFolderIn(diagrams, "v2"), join(diagrams, "v2"));
  // A version not made yet (diagram:import writes a new one).
  assert.equal(await versionFolderIn(diagrams, "v3"), join(diagrams, "v3"));
});

test("a reference's size is checked before it is read", async () => {
  const { folder } = await setup();

  await writeFile(join(folder, "references", "big.png"), Buffer.alloc(2048));
  await writeFile(join(folder, "references", "small.png"), Buffer.alloc(16));
  await assert.rejects(readLimited(folder, "references/big.png", 1024), /is over/);
  assert.equal((await readLimited(folder, "references/small.png", 1024)).byteLength, 16);
  await assert.rejects(readLimited(folder, "references", 1024), /not a file/);
});
