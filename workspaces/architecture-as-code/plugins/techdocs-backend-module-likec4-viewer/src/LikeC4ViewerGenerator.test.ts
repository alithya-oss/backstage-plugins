/*
 * Copyright 2026 The Alithya Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createMockDirectory } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { CommandRunner, LikeC4ViewerGenerator } from './LikeC4ViewerGenerator';

const mockDir = createMockDirectory();

const logger = { info: jest.fn(), warn: jest.fn() };

// Writes an index.html in the -o folder, like `likec4 build`.
const runner = jest.fn<ReturnType<CommandRunner>, Parameters<CommandRunner>>(
  async (_file, args) => {
    const out = args[args.indexOf('-o') + 1];
    await fs.mkdir(out, { recursive: true });
    await fs.writeFile(path.join(out, 'index.html'), '<html></html>');
    return { stdout: 'built', stderr: '' };
  },
);

const inner = { run: jest.fn(async () => {}) };

const runOptions = () => ({
  inputDir: mockDir.resolve('input'),
  outputDir: mockDir.resolve('site'),
  logger: logger as any,
});

beforeEach(() => {
  mockDir.clear();
  jest.clearAllMocks();
});

describe('LikeC4ViewerGenerator', () => {
  it('builds one viewer per data project, after the inner generator', async () => {
    mockDir.setContent({
      input: {
        'mkdocs.yml': 'site_name: x\ndocs_dir: "content"\n',
        content: {
          'index.md': '# Home',
          architecture: {
            c4: { 'likec4.config.json': '{}', 'model.c4': '' },
          },
          other: { '.likec4rc': '{}' },
          code: { 'likec4.config.ts': 'export default {}' },
          node_modules: { pkg: { 'likec4.config.json': '{}' } },
          '.hidden': { 'likec4.config.json': '{}' },
        },
      },
    });
    const generator = new LikeC4ViewerGenerator({
      generator: inner,
      command: ['npx', '-y', 'likec4@1.61.1'],
      runner,
    });
    const options = runOptions();
    await generator.run(options);

    expect(inner.run).toHaveBeenCalledWith(options);
    expect(inner.run.mock.invocationCallOrder[0]).toBeLessThan(
      runner.mock.invocationCallOrder[0],
    );
    expect(runner).toHaveBeenCalledTimes(2);
    const [file, args, { timeout }] = runner.mock.calls[0];
    expect(file).toBe('npx');
    expect(timeout).toBe(300000);
    expect(args).toEqual([
      '-y',
      'likec4@1.61.1',
      'build',
      '--base',
      './',
      '--use-hash-history',
      '--no-build-webcomponent',
      '--no-use-dot',
      '-o',
      mockDir.resolve('site/architecture/c4/viewer'),
      mockDir.resolve('input/content/architecture/c4'),
    ]);
    expect(runner.mock.calls[1][1]).toContain(
      mockDir.resolve('site/other/viewer'),
    );
    await expect(
      fs.access(mockDir.resolve('site/architecture/c4/viewer/index.html')),
    ).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("skipped the project in 'code'"),
    );
  });

  it('reads the config, defaults to docs/, and does nothing without a project', async () => {
    mockDir.setContent({
      input: { 'mkdocs.yml': 'site_name: x\n', docs: { 'index.md': '# x' } },
    });
    const generator = LikeC4ViewerGenerator.fromConfig(
      new ConfigReader({
        techdocs: {
          likec4Viewer: { command: ['likec4'], outputDirName: 'model' },
        },
      }),
      { generator: inner, runner },
    );
    await generator.run(runOptions());
    expect(inner.run).toHaveBeenCalled();
    expect(runner).not.toHaveBeenCalled();

    expect(
      () =>
        new LikeC4ViewerGenerator({
          generator: inner,
          outputDirName: '../x',
        }),
    ).toThrow(/outputDirName/);
  });

  it('logs a failed viewer build without failing the docs build', async () => {
    mockDir.setContent({
      input: {
        'mkdocs.yml': 'docs_dir: docs\n',
        docs: { 'likec4.config.json': '{}' },
      },
    });
    const failing: CommandRunner = async () => {
      throw new Error('likec4: not found');
    };
    const generator = new LikeC4ViewerGenerator({
      generator: inner,
      runner: failing,
    });
    await expect(generator.run(runOptions())).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("viewer of '.' was not built: likec4: not found"),
    );
  });

  it('refuses a docs_dir outside the input folder', async () => {
    mockDir.setContent({ input: { 'mkdocs.yml': 'docs_dir: ../../etc\n' } });
    const generator = new LikeC4ViewerGenerator({ generator: inner, runner });
    await expect(generator.run(runOptions())).rejects.toThrow(
      /outside the input folder/,
    );
    expect(runner).not.toHaveBeenCalled();
  });
});
