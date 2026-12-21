export type FileViewMode = "path" | "tree";

export interface FileRow<T> {
  key: string;
  name: string;
  /** Shown next to the name in the path view. */
  directory: string;
  path: string;
  depth: number;
  /** Every file this row stands for: one, or all those inside a folder. */
  files: T[];
  isFolder: boolean;
}

interface Folder<T> {
  name: string;
  path: string;
  folders: Folder<T>[];
  files: T[];
}

export function splitPath(path: string) {
  // Git ends an untracked folder with a slash.
  const cut = path.lastIndexOf("/", path.length - 2);
  return { name: path.slice(cut + 1), directory: cut < 0 ? "" : path.slice(0, cut) };
}

/** Rows in display order. Folders are open unless their path is in `closed`. */
export function fileRows<T extends { path: string }>(
  files: T[],
  viewMode: FileViewMode,
  closed: ReadonlySet<string>,
): FileRow<T>[] {
  const fileRow = (file: T, depth: number): FileRow<T> =>
    ({ key: `file:${file.path}`, ...splitPath(file.path), path: file.path, depth, files: [file], isFolder: false });

  if (viewMode === "path") {
    return files.map((file) => fileRow(file, 0));
  }

  const rows: FileRow<T>[] = [];
  const addRows = (folder: Folder<T>, depth: number) => {
    for (const child of [...folder.folders].sort(byName)) {
      // A chain of folders with nothing else in it is one row: src/components.
      let last = child;
      let name = child.name;
      while (last.files.length === 0 && last.folders.length === 1) {
        last = last.folders[0];
        name += `/${last.name}`;
      }
      rows.push({
        key: `folder:${last.path}`, name, directory: "", path: last.path, depth, files: allFiles(last), isFolder: true,
      });
      if (!closed.has(last.path)) addRows(last, depth + 1);
    }
    rows.push(...folder.files.map((file) => fileRow(file, depth)).sort(byName));
  };
  addRows(buildTree(files), 0);
  return rows;
}

function buildTree<T extends { path: string }>(files: T[]) {
  const root: Folder<T> = { name: "", path: "", folders: [], files: [] };
  const byPath = new Map([["", root]]);
  const folderAt = (path: string): Folder<T> => {
    const known = byPath.get(path);
    if (known) return known;
    const { name, directory } = splitPath(path);
    const folder: Folder<T> = { name, path, folders: [], files: [] };
    byPath.set(path, folder);
    folderAt(directory).folders.push(folder);
    return folder;
  };
  for (const file of files) folderAt(splitPath(file.path).directory).files.push(file);
  return root;
}

function allFiles<T>(folder: Folder<T>): T[] {
  return [...folder.folders.flatMap(allFiles), ...folder.files];
}

function byName(left: { name: string }, right: { name: string }) {
  return left.name.localeCompare(right.name);
}

export function folderPaths<T extends { path: string }>(files: T[]) {
  return new Set(fileRows(files, "tree", new Set()).filter((row) => row.isFolder).map((row) => row.path));
}
