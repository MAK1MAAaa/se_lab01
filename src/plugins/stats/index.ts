import {
  Arguments, Command, type CommandProvider, type Editor,
  type Plugin, type PluginContext, type ReadonlyShapeView,
} from '../../extension/index.js';
import manifest from './package.json' with { type: 'json' };

class StatsCommand extends Command {
  override async execute(editor: Editor): Promise<readonly string[]> {
    const counts = new Map<string, number>();
    let total = 0;
    let containers = 0;

    function visit(shape: ReadonlyShapeView): void {
      if (shape.isContainer) {
        containers++;
        for (const child of shape.children) visit(child);
      } else {
        total++;
        counts.set(shape.type, (counts.get(shape.type) ?? 0) + 1);
      }
    }

    for (const shape of editor.viewDocument().children) visit(shape);
    const parts = Array.from(counts, ([type, count]) => `${type}: ${count}`);
    parts.push(`(total ${total}, containers ${containers})`);
    return [parts.join('  ')];
  }
}

class StatsProvider implements CommandProvider {
  readonly name = 'stats';
  readonly usage = 'stats';
  readonly description = 'Count leaves by shape type and count containers.';

  create(args: readonly string[]): Command {
    new Arguments(args).count(0, 0, this.usage);
    return new StatsCommand();
  }
}

class StatsPlugin implements Plugin {
  readonly name = manifest.name;

  activate(context: PluginContext): void {
    context.registerCommand(new StatsProvider());
  }
}

export default new StatsPlugin();
