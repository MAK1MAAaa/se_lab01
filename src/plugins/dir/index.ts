import {
  Arguments, Command, type CommandProvider, type Plugin, type PluginContext,
} from '../../extension/index.js';
import { NodeDirectoryAccess, type DirectoryAccess, type DirectoryEntry } from './DirectoryAccess.js';
import manifest from './package.json' with { type: 'json' };

const sections = [
  ['directory', '[DIR]'],
  ['file', '[FILE]'],
  ['other', '[OTHER]'],
] as const;

class DirCommand extends Command {
  constructor(private readonly directory: DirectoryAccess) { super(); }

  override async execute(): Promise<readonly string[]> {
    let path = '.';
    let entries: readonly DirectoryEntry[];
    try {
      path = this.directory.currentDirectory();
      entries = await this.directory.list(path);
    } catch {
      throw new Error(`cannot read directory: ${path}`);
    }

    const groups: Record<DirectoryEntry['kind'], string[]> = { directory: [], file: [], other: [] };
    for (const { name, kind } of entries) {
      if (name !== '.' && name !== '..') groups[kind].push(name);
    }
    const lines = sections.flatMap(([kind, marker]) =>
      groups[kind].sort().map(name => {
        const label = /[\r\n]/u.test(name) ? JSON.stringify(name) : name;
        return `${marker}  ${label}`;
      }),
    );
    return lines.length > 0 ? lines : ['(empty directory)'];
  }
}

class DirProvider implements CommandProvider {
  readonly name = 'dir';
  readonly usage = 'dir';
  readonly description = 'List entries in the current working directory.';

  constructor(private readonly directory: DirectoryAccess) {}

  create(args: readonly string[]): Command {
    new Arguments(args).count(0, 0, this.usage);
    return new DirCommand(this.directory);
  }
}

export class DirPlugin implements Plugin {
  readonly name = manifest.name;

  constructor(private readonly directory: DirectoryAccess) {}

  activate(context: PluginContext): void {
    context.registerCommand(new DirProvider(this.directory));
  }
}

export default new DirPlugin(new NodeDirectoryAccess());
