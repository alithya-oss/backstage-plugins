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
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Config } from '@backstage/config';
import type {
  GeneratorBase,
  GeneratorRunOptions,
} from '@backstage/plugin-techdocs-node';

/**
 * Runs a command without a shell and resolves with its output.
 *
 * @public
 */
export type CommandRunner = (
  file: string,
  args: string[],
  options: { timeout: number },
) => Promise<{ stdout: string; stderr: string }>;

const defaultRunner: CommandRunner = (file, args, options) =>
  new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout: options.timeout, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(Object.assign(error, { stdout, stderr }));
        } else {
          resolve({ stdout: String(stdout), stderr: String(stderr) });
        }
      },
    );
  });

/**
 * LikeC4 project files that are plain data. `likec4.config.{js,ts,...}` files
 * are code that the CLI would run, so the projects they define are skipped.
 */
const DATA_CONFIG_FILES = new Set(['likec4.config.json', '.likec4rc']);
const CODE_CONFIG_FILE = /^likec4\.config\.(c|m)?(j|t)s$/;
const MAX_DEPTH = 10;
const OUTPUT_DIR_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** A LikeC4 project found in the docs folder. */
export type LikeC4Project = {
  /** Absolute path of the project folder. */
  dir: string;
  /** Path of the project folder relative to the docs folder (`''` for root). */
  relativeDir: string;
};

/**
 * Options of {@link LikeC4ViewerGenerator}.
 *
 * @public
 */
export type LikeC4ViewerGeneratorOptions = {
  /** The generator that builds the site, usually the default MkDocs one. */
  generator: GeneratorBase;
  /** CLI executable and its first arguments. Defaults to `['likec4']`. */
  command?: string[];
  /** Folder, inside the project folder of the site, of the viewer. */
  outputDirName?: string;
  /** Time limit of one `likec4 build`, in milliseconds. */
  timeoutMs?: number;
  /** Replaces the process runner, for tests. */
  runner?: CommandRunner;
};

/**
 * Reads `docs_dir` from the `mkdocs.yml` of the input folder and returns the
 * absolute docs folder. Falls back to `docs`; never leaves the input folder.
 */
export async function resolveDocsDir(inputDir: string): Promise<string> {
  let docsDir = 'docs';
  for (const name of ['mkdocs.yml', 'mkdocs.yaml']) {
    try {
      const content = await fs.readFile(path.join(inputDir, name), 'utf8');
      const match = content.match(/^docs_dir:\s*['"]?([^'"#\r\n]+?)['"]?\s*$/m);
      if (match) docsDir = match[1];
      break;
    } catch {
      // Try the next name.
    }
  }
  const root = path.resolve(inputDir);
  const resolved = path.resolve(root, docsDir);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error(`docs_dir ${docsDir} is outside the input folder`);
  }
  return resolved;
}

/**
 * Lists the LikeC4 projects of the docs folder: each folder with a
 * `likec4.config.json` or `.likec4rc`. Hidden folders and `node_modules` are
 * not searched. Projects defined by a code config are returned in `skipped`.
 */
export async function findLikeC4Projects(
  docsDir: string,
): Promise<{ projects: LikeC4Project[]; skipped: string[] }> {
  const projects: LikeC4Project[] = [];
  const skipped: string[] = [];
  const walk = async (dir: string, depth: number) => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const files = entries.filter(e => e.isFile()).map(e => e.name);
    const relativeDir = path.relative(docsDir, dir);
    if (files.some(name => DATA_CONFIG_FILES.has(name))) {
      projects.push({ dir, relativeDir });
    } else if (files.some(name => CODE_CONFIG_FILE.test(name))) {
      skipped.push(relativeDir);
    }
    if (depth >= MAX_DEPTH) return;
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      await walk(path.join(dir, entry.name), depth + 1);
    }
  };
  await walk(docsDir, 0);
  return { projects, skipped };
}

/**
 * TechDocs generator that runs another generator, then publishes the full
 * LikeC4 viewer of each LikeC4 project of the docs folder. The viewer of the
 * project in `<docs>/a/b` is written to `<site>/a/b/viewer/`.
 *
 * A failed viewer build is logged and does not fail the docs build.
 *
 * @public
 */
export class LikeC4ViewerGenerator implements GeneratorBase {
  private readonly generator: GeneratorBase;
  private readonly command: string[];
  private readonly outputDirName: string;
  private readonly timeoutMs: number;
  private readonly runner: CommandRunner;

  /** Reads the options from `techdocs.likec4Viewer`. */
  static fromConfig(
    config: Config,
    options: { generator: GeneratorBase; runner?: CommandRunner },
  ): LikeC4ViewerGenerator {
    const viewer = config.getOptionalConfig('techdocs.likec4Viewer');
    return new LikeC4ViewerGenerator({
      ...options,
      command: viewer?.getOptionalStringArray('command'),
      outputDirName: viewer?.getOptionalString('outputDirName'),
      timeoutMs: viewer?.getOptionalNumber('timeoutMs'),
    });
  }

  constructor(options: LikeC4ViewerGeneratorOptions) {
    this.generator = options.generator;
    this.command = options.command?.length ? options.command : ['likec4'];
    this.outputDirName = options.outputDirName ?? 'viewer';
    this.timeoutMs = options.timeoutMs ?? 5 * 60 * 1000;
    this.runner = options.runner ?? defaultRunner;
    if (!OUTPUT_DIR_NAME.test(this.outputDirName)) {
      throw new Error(
        `Invalid techdocs.likec4Viewer.outputDirName: ${this.outputDirName}`,
      );
    }
  }

  /** Runs the inner generator, then builds the viewer of each project. */
  async run(options: GeneratorRunOptions): Promise<void> {
    await this.generator.run(options);
    const { logger } = options;
    const docsDir = await resolveDocsDir(options.inputDir);
    const { projects, skipped } = await findLikeC4Projects(docsDir).catch(
      () => ({ projects: [], skipped: [] }),
    );
    for (const dir of skipped) {
      logger.warn(
        `LikeC4 viewer: skipped the project in '${
          dir || '.'
        }', its config is code; use likec4.config.json`,
      );
    }
    for (const project of projects) {
      await this.buildViewer(project, options);
    }
  }

  private async buildViewer(
    project: LikeC4Project,
    { outputDir, logger, logStream }: GeneratorRunOptions,
  ) {
    const out = path.join(outputDir, project.relativeDir, this.outputDirName);
    const [file, ...prefix] = this.command;
    const args = [
      ...prefix,
      'build',
      '--base',
      './',
      '--use-hash-history',
      '--no-build-webcomponent',
      '--no-use-dot',
      '-o',
      out,
      project.dir,
    ];
    const where = project.relativeDir || '.';
    logger.info(`LikeC4 viewer: building '${where}' into ${out}`);
    try {
      await fs.rm(out, { recursive: true, force: true });
      const { stdout, stderr } = await this.runner(file, args, {
        timeout: this.timeoutMs,
      });
      logStream?.write(stdout);
      logStream?.write(stderr);
      await fs.access(path.join(out, 'index.html'));
    } catch (error) {
      logger.warn(
        `LikeC4 viewer: the viewer of '${where}' was not built: ${
          (error as Error).message
        }`,
      );
    }
  }
}
