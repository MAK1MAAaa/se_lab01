import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const main = fileURLToPath(new URL('../src/presentation/main.ts', import.meta.url));
const config = fileURLToPath(new URL('../plugins.config.json', import.meta.url));
const transcript = new URL('../doc/transcript/phase2-commands.commands', import.meta.url);
const expected = new URL('../doc/transcript/phase2-commands.stdout.txt', import.meta.url);

async function workspace(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'svg-command-plugins-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, 'work');
  await mkdir(cwd);
  return { root, cwd };
}

function run(cwd: string, args: readonly string[]) {
  const result = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), main, ...args], {
    cwd, timeout: 15_000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return { stdout: result.stdout, stderr: result.stderr, status: result.status };
}

test('code and config replay stats and dir byte-for-byte in the same fixed working directory', async (t) => {
  const { root, cwd } = await workspace(t);
  await mkdir(join(root, 'drawings'));
  await mkdir(join(cwd, 'plugins'));
  await mkdir(join(cwd, 'docs'));
  for (const file of ['a.txt', 'docs/nested.txt', 'Z.svg', '.env']) {
    await writeFile(join(cwd, file), '');
  }

  const script = ['--script', fileURLToPath(transcript)];
  const saved = join(root, 'drawings', 'scene.svg');
  const code = run(cwd, ['--with-plugins', ...script]);
  assert.equal(code.status, 0, code.stdout.toString());
  assert.deepEqual(code.stderr, Buffer.alloc(0));
  assert.deepEqual(code.stdout, await readFile(expected));
  const codeSvg = await readFile(saved);
  for (const args of [[...script, '--with-plugins'], ['--config', config, ...script]]) {
    await rm(saved);
    assert.deepEqual(run(cwd, args), code);
    assert.deepEqual(await readFile(saved), codeSvg);
  }

  const help = run(cwd, ['--with-plugins', '--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout.toString(), /^stats +Count leaves/m);
  assert.match(help.stdout.toString(), /^dir +List entries/m);
  assert.deepEqual(run(cwd, ['--help', '--with-plugins']), help);
  assert.deepEqual(run(cwd, ['--config', config, '--help']), help);
});

test('--script consumes its next argument even when the filename looks like an assembly flag', async (t) => {
  const { cwd } = await workspace(t);
  for (const filename of ['--with-plugins', '--config']) {
    await writeFile(join(cwd, filename), 'init\nstats\n');
    const result = run(cwd, ['--with-plugins', '--script', filename]);
    assert.equal(result.status, 0);
    assert.equal(result.stdout.toString(), 'canvas 800x600 created\n(total 0, containers 0)\n');
    assert.deepEqual(result.stderr, Buffer.alloc(0));
  }
});

test('duplicate and conflicting assembly flags fail before script execution', async (t) => {
  const { root, cwd } = await workspace(t);
  const script = join(root, 'commands.txt');
  await writeFile(script, 'init\nsave unexpected.svg\n');
  const conflict = 'error: --with-plugins cannot be used with --config';
  for (const { args, error } of [
    { args: ['--with-plugins', '--script', script, '--with-plugins'], error: 'error: duplicate option: --with-plugins' },
    { args: ['--with-plugins', '--config', config, '--script', script], error: conflict },
    { args: ['--config', config, '--script', script, '--with-plugins'], error: conflict },
  ]) {
    const result = run(cwd, args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout.toString(), `${error}\n`);
    assert.deepEqual(result.stderr, Buffer.alloc(0));
    assert.deepEqual(await readdir(cwd), []);
  }
});

test('each command can be disabled independently in config, including its help entry', async (t) => {
  const { root, cwd } = await workspace(t);
  const customConfig = join(root, 'plugins.json');
  const script = join(root, 'commands.txt');
  await writeFile(script, 'help\ninit\nstats\ndir\n');
  for (const enabled of ['stats', 'dir']) {
    const plugins = ['stats', 'dir'].map(name => ({
      module: new URL(`../src/plugins/${name}/`, import.meta.url).href,
      enabled: name === enabled,
    }));
    await writeFile(customConfig, JSON.stringify({ plugins }));
    const result = run(cwd, ['--config', customConfig, '--script', script]);
    assert.equal(result.status, 1);
    assert.deepEqual(result.stderr, Buffer.alloc(0));
    const output = result.stdout.toString();
    const disabled = enabled === 'stats' ? 'dir' : 'stats';
    assert.match(output, new RegExp(`^${enabled} +\\S`, 'm'));
    assert.doesNotMatch(output, new RegExp(`^${disabled} +\\S`, 'm'));
    assert.deepEqual(output.trimEnd().split('\n').slice(-2), enabled === 'stats'
      ? ['(total 0, containers 0)', 'error: unknown command: dir']
      : ['error: unknown command: stats', '(empty directory)']);
  }
});
