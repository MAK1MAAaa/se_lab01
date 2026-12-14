import { readdir } from 'node:fs/promises';

export interface DirectoryEntry {
  readonly name: string;
  readonly kind: 'directory' | 'file' | 'other';
}

/** The command needs only the working directory and its immediate entries. */
export interface DirectoryAccess {
  currentDirectory(): string;
  list(path: string): Promise<readonly DirectoryEntry[]>;
}

export class NodeDirectoryAccess implements DirectoryAccess {
  currentDirectory(): string {
    return process.cwd();
  }

  async list(path: string): Promise<readonly DirectoryEntry[]> {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.map(entry => ({
      name: entry.name,
      kind: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other',
    }));
  }
}
