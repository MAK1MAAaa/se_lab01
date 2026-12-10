import { fileURLToPath } from 'node:url';
import { startCli } from '../assembly/startCli.js';
import type { CodePlugin } from '../assembly/loader/PluginLoader.js';

const plugins: readonly CodePlugin[] = [
  { module: './plugins/box', load: () => import('../plugins/box/index.js') },
  { module: './plugins/modified-star', load: () => import('../plugins/modified-star/index.js') },
  { module: './plugins/stats', load: () => import('../plugins/stats/index.js') },
  { module: './plugins/dir', load: () => import('../plugins/dir/index.js') },
];

const args = process.argv.slice(2);
if (args[0] === '--with-plugins') {
  const moduleRoot = fileURLToPath(new URL('../', import.meta.url));
  await startCli(args.slice(1), plugins, moduleRoot);
} else {
  await startCli(args);
}
