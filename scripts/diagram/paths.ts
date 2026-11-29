/**
 * Where the diagram scripts may read and write. Only a developer runs them, on their own
 * checkout, but every path still stays in its folder: a version name is checked before it becomes
 * a path, and each file is resolved through its symlinks (`realpath`) and refused when it leads
 * outside the folder it belongs to. No dependency here, so the tests import it alone.
 */
import { mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** `v1`, `v2`, … : the only names a diagram version folder may have. */
export const versionPattern = /^v[0-9]{1,3}$/;

export function checkedVersion(version: string): string {
  if (!versionPattern.test(version)) {
    throw new Error(`diagram version "${version}" is not like v2 (v and a number)`);
  }

  return version;
}

/** Whether `path` lies strictly inside `root`, both absolute, by their text alone. */
export function isInside(root: string, path: string): boolean {
  const rest = relative(root, path);

  return rest !== "" && rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest);
}

/**
 * The real path of `path` with every symlink resolved. A path that doesn't exist yet (a file
 * about to be written, a new version folder) resolves through its deepest existing parent.
 */
export async function realTarget(path: string): Promise<string> {
  const found = await realpath(path).then(
    (real) => real,
    () => null,
  );

  if (found !== null) return found;

  const parent = dirname(path);

  if (parent === path) return path;

  return join(await realTarget(parent), basename(path));
}

/**
 * `child` (relative to `folder`, or absolute) as an absolute path, once it is sure to stay in
 * `folder`: by its text, and again with every symlink resolved, so a link that points outside
 * is refused.
 */
export async function inside(folder: string, child: string): Promise<string> {
  const root = resolve(folder);
  const path = resolve(root, child);

  if (!isInside(root, path)) throw new Error(`${child} is outside ${folder}`);

  const [realRoot, real] = await Promise.all([realTarget(root), realTarget(path)]);

  if (!isInside(realRoot, real)) throw new Error(`${child} leads outside ${folder} (a symlink)`);

  return path;
}

/** The folder of `version` under `parent` (f13-diagram), refused when it leads outside it. */
export async function versionFolderIn(parent: string, version: string): Promise<string> {
  return inside(parent, checkedVersion(version));
}

/** Read a file of `folder`, refused when it is not a file or is over `limit` bytes, before reading it. */
export async function readLimited(folder: string, child: string, limit: number): Promise<Buffer> {
  const path = await inside(folder, child);
  const info = await stat(path);

  if (!info.isFile()) throw new Error(`${child} is not a file`);

  if (info.size > limit) throw new Error(`${child} is over ${Math.round(limit / 1024 / 1024)} MB`);

  return readFile(path);
}

/** Read a text file of `folder`. */
export async function readInside(folder: string, child: string): Promise<string> {
  return readFile(await inside(folder, child), "utf8");
}

/**
 * The path a file of `folder` is about to be written to, its parent folders made; refused when
 * it leads outside. Nothing is written, so another program (ImageMagick) may write it.
 */
export async function outputInside(folder: string, child: string): Promise<string> {
  const path = await inside(folder, child);

  await mkdir(dirname(path), { recursive: true });
  // Checked again once the parents exist: one of them may be a link made meanwhile.
  await inside(folder, child);

  return path;
}

/** Write a file of `folder`, making its parent folders; refused when it leads outside. */
export async function writeInside(
  folder: string,
  child: string,
  data: string | Uint8Array,
): Promise<string> {
  const path = await outputInside(folder, child);

  await writeFile(path, data);

  return path;
}
