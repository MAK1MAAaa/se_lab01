import { fileURLToPath } from 'node:url';
import { startCli } from '../assembly/startCli.js';
import type { CodePlugin } from '../assembly/loader/PluginLoader.js';

const plugins: readonly CodePlugin[] = [
  { module: './plugins/box', load: () => import('../plugins/box/index.js') },
  { module: './plugins/modified-star', load: () => import('../plugins/modified-star/index.js') },
  { module: './plugins/stats', load: () => import('../plugins/stats/index.js') },
  { module: './plugins/dir', load: () => import('../plugins/dir/index.js') },
];

function optionError(message: string): void {
  process.stdout.write(`error: ${message}\n`);
  process.exitCode = 1;
}

const args = process.argv.slice(2);
const cliArgs: string[] = [];
let withPluginsCount = 0;
let hasConfig = false;
for (let i = 0; i < args.length; i++) {
  const arg = args[i]!;
  if (arg === '--with-plugins') {
    withPluginsCount++;
    continue;
  }
  if (arg === '--config') hasConfig = true;
  cliArgs.push(arg);
  // A script filename can itself be "--with-plugins" or "--config".
  if (arg === '--script' && i + 1 < args.length) cliArgs.push(args[++i]!);
}

if (withPluginsCount === 0) {
  await startCli(cliArgs);
} else if (withPluginsCount > 1) {
  optionError('duplicate option: --with-plugins');
} else if (hasConfig) {
  optionError('--with-plugins cannot be used with --config');
} else {
  const moduleRoot = fileURLToPath(new URL('../', import.meta.url));
  await startCli(cliArgs, plugins, moduleRoot);
}
