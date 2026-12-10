import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const codeMain = fileURLToPath(new URL('./fixtures/member-c-cli.ts', import.meta.url));
const configMain = fileURLToPath(new URL('../src/presentation/main.ts', import.meta.url));
const transcriptDir = new URL('../doc/transcript/', import.meta.url);

function run(cwd: string, entryPoint: string, args: readonly string[]) {
  const result = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), entryPoint, ...args], {
    cwd, timeout: 15_000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return { stdout: result.stdout, stderr: result.stderr, status: result.status };
}

for (const scenario of [
  { name: 'phase1-box', withStar: false, savedSvg: 'flowchart-box.svg' },
  { name: 'phase2-box-star', withStar: true, savedSvg: 'labels.svg' },
]) {
  test(`code and config CLI assembly replay ${scenario.name} with identical bytes`, async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'svg-member-c-transcript-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const input = fileURLToPath(new URL(`${scenario.name}.commands`, transcriptDir));
    const config = join(cwd, 'member-c.config.json');
    const names = scenario.withStar ? ['box', 'modified-star'] : ['box'];
    const plugins = names.map(name => ({ module: new URL(`../src/plugins/${name}/`, import.meta.url).href }));
    await writeFile(config, JSON.stringify({ plugins }));

    const svg = join(cwd, scenario.savedSvg);
    const codeArgs = scenario.withStar ? ['--with-star'] : [];
    const code = run(cwd, codeMain, [...codeArgs, '--script', input]);
    assert.equal(code.status, 0, code.stdout.toString());
    assert.deepEqual(code.stderr, Buffer.alloc(0));
    assert.deepEqual(code.stdout, await readFile(new URL(`${scenario.name}.stdout.txt`, transcriptDir)));
    const codeSvg = await readFile(svg);
    assert.deepEqual(codeSvg, await readFile(new URL(`${scenario.name}.expected.svg`, transcriptDir)));
    await rm(svg);

    const configured = run(cwd, configMain, ['--config', config, '--script', input]);
    assert.deepEqual(configured, code);
    assert.deepEqual(await readFile(svg), codeSvg);
  });
}
