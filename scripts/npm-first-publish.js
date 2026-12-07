#!/usr/bin/env node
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
import { execFile as execFileCb, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);

const SCOPE = '@alithya-oss/';
const WORKSPACE_PATTERN = /^[a-z0-9-]+$/;
const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const LOG_TAIL_LINES = 20;
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

const USAGE = `First publish of ${SCOPE}* packages that do not exist on npm yet.
npm trusted publishing (used by CI) only works for existing packages, so
these need one manual publish from a maintainer's machine.

The script builds origin/main in a temporary git worktree (your checkout and
any running dev server are not touched), packs each new package with
\`yarn pack\` (resolves workspace:/backstage: protocols and runs prepack), and
publishes the tarball with the npm CLI, which uses your \`npm login\` session
and asks for 2FA. Packages already on npm are skipped.

Usage:
  node scripts/npm-first-publish.js [--dry-run] [--ref origin/main] workspace...
  e.g. node scripts/npm-first-publish.js aws mcp-chat

Options:
  --dry-run    Build and pack only, print what would be published.
  --ref <ref>  Git ref to build (default: origin/main).
  -h, --help   Show this help.

Afterwards register the trusted publisher for the new packages:
  node scripts/npm-trust-github.js --apply <workspace...>
`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

function parseArgs(argv) {
  const options = { dryRun: false, ref: 'origin/main', workspaces: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        console.log(USAGE);
        process.exit(0);
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--ref':
        if (argv[i + 1] === undefined) {
          fail(`Option --ref needs a value.\n\n${USAGE}`);
        }
        options.ref = argv[++i];
        break;
      default:
        if (arg.startsWith('-')) {
          fail(`Unknown option: ${arg}\n\n${USAGE}`);
        }
        options.workspaces.push(arg);
    }
  }

  if (options.workspaces.length === 0) {
    fail(`Name at least one workspace, e.g. aws mcp-chat.\n\n${USAGE}`);
  }
  if (!REF_PATTERN.test(options.ref)) {
    fail(`Invalid --ref "${options.ref}".`);
  }
  for (const workspace of options.workspaces) {
    if (!WORKSPACE_PATTERN.test(workspace)) {
      fail(
        `Invalid workspace name "${workspace}": expected ${WORKSPACE_PATTERN}.`,
      );
    }
  }
  return options;
}

/** Runs a command without a shell and never throws on a non-zero exit. */
async function run(cmd, args, options = {}) {
  try {
    const { stdout, stderr } = await execFile(cmd, args, {
      maxBuffer: 64 * 1024 * 1024,
      ...options,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    if (typeof error.code !== 'number') {
      throw error;
    }
    return {
      code: error.code,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
    };
  }
}

/** Runs a command hiding its output; on failure prints the tail of it. */
function runQuiet(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let size = 0;
    const collect = chunk => {
      chunks.push(chunk);
      size += chunk.length;
      // Keep memory bounded: only the tail is ever printed.
      while (size > 1024 * 1024 && chunks.length > 1) {
        size -= chunks.shift().length;
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) {
        resolve();
        return;
      }
      const tail = Buffer.concat(chunks)
        .toString('utf8')
        .trimEnd()
        .split('\n')
        .slice(-LOG_TAIL_LINES);
      console.error(
        `Command failed (exit ${code}): ${[cmd, ...args].join(' ')}`,
      );
      console.error(tail.join('\n'));
      reject(new Error(`${cmd} ${args[0] ?? ''} failed`.trim()));
    });
  });
}

/** Runs a command with inherited stdio so npm can prompt for OTP. */
function runInteractive(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', code => resolve(code ?? 1));
  });
}

async function findRepoRoot() {
  const { stdout } = await execFile('git', ['rev-parse', '--show-toplevel']);
  return stdout.trim();
}

async function createWorktree(repoRoot, worktree, ref) {
  await removeWorktree(repoRoot, worktree);
  await execFile('git', ['worktree', 'add', '-q', '--detach', worktree, ref], {
    cwd: repoRoot,
  });
  const { stdout } = await execFile('git', ['log', '--oneline', '-1'], {
    cwd: worktree,
  });
  console.log(`Building ${stdout.trim()} in ${worktree}`);
}

async function removeWorktree(repoRoot, worktree) {
  await run('git', ['worktree', 'remove', '--force', worktree], {
    cwd: repoRoot,
  });
  if (existsSync(worktree)) {
    await rm(worktree, { recursive: true, force: true });
  }
  await run('git', ['worktree', 'prune'], { cwd: repoRoot });
}

async function isOnNpm(name) {
  const result = await run('npm', ['view', name, 'name']);
  if (result.code === 0) {
    return true;
  }
  if (/E404|404 Not Found/.test(result.stderr)) {
    return false;
  }
  throw new Error(
    `npm view ${name} failed: ${result.stderr.trim().split('\n').pop()}`,
  );
}

/** Public packages of a workspace in the scope that are not on npm yet. */
async function findNewPackages(workspaceDir) {
  const { code, stdout, stderr } = await run(
    'yarn',
    ['workspaces', 'list', '--no-private', '--json'],
    {
      cwd: workspaceDir,
    },
  );
  if (code !== 0) {
    throw new Error(
      `yarn workspaces list failed: ${stderr.trim().split('\n').pop()}`,
    );
  }
  const packages = stdout
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))
    .filter(({ name }) => name?.startsWith(SCOPE));

  const fresh = [];
  for (const { name, location } of packages) {
    if (await isOnNpm(name)) {
      console.log(`      already on npm: ${name}`);
    } else {
      fresh.push({ name, location });
    }
  }
  return fresh;
}

/** Reads the manifest of a tarball produced by `yarn pack`. */
async function readPackedManifest(tarball) {
  const { stdout } = await execFile('tar', [
    '-xOzf',
    tarball,
    'package/package.json',
  ]);
  return JSON.parse(stdout);
}

/** Dependency ranges that `yarn pack` should have resolved but did not. */
function findUnresolvedRanges(manifest) {
  const unresolved = [];
  for (const field of DEPENDENCY_FIELDS) {
    for (const [dep, range] of Object.entries(manifest[field] ?? {})) {
      if (/^(workspace|backstage):/.test(range)) {
        unresolved.push(`${field}.${dep}: ${range}`);
      }
    }
  }
  return unresolved;
}

async function packAndPublish(
  { name, location },
  workspaceDir,
  outDir,
  options,
  summary,
) {
  const tarball = join(
    outDir,
    `${name.replace('@', '').replace('/', '-')}.tgz`,
  );
  await runQuiet(
    'yarn',
    ['pack', '--out', tarball],
    join(workspaceDir, location),
  );

  const manifest = await readPackedManifest(tarball);
  const unresolved = findUnresolvedRanges(manifest);
  if (unresolved.length > 0) {
    console.error(
      `FAIL  ${name}: packed package.json still has workspace:/backstage: ranges`,
    );
    console.error(unresolved.map(entry => `        ${entry}`).join('\n'));
    summary.failed.push(name);
    return;
  }

  const id = `${name}@${manifest.version}`;
  const publishArgs = ['publish', tarball, '--access', 'public'];
  if (options.dryRun) {
    console.log(
      `TODO  ${id}: npm publish ${basename(tarball)} --access public`,
    );
    summary.dryRun.push(id);
    return;
  }

  console.log(`PUB   ${id}`);
  if ((await runInteractive('npm', publishArgs)) === 0) {
    summary.published.push(id);
  } else {
    console.error(`FAIL  ${name}`);
    summary.failed.push(name);
  }
}

async function processWorkspace(workspace, worktree, outDir, options, summary) {
  const workspaceDir = join(worktree, 'workspaces', workspace);
  if (!existsSync(workspaceDir)) {
    console.error(`Workspace ${workspace} not found`);
    summary.failed.push(`workspace:${workspace}`);
    return;
  }

  const fresh = await findNewPackages(workspaceDir);
  console.log(`\n== ${workspace}: ${fresh.length} new package(s)`);
  if (fresh.length === 0) {
    return;
  }

  console.log(
    `Installing and building ${workspace} (this takes a few minutes)`,
  );
  await runQuiet('yarn', ['install', '--immutable'], workspaceDir);
  await runQuiet('yarn', ['tsc'], workspaceDir);
  await runQuiet('yarn', ['build:all'], workspaceDir);

  for (const pkg of fresh) {
    try {
      await packAndPublish(pkg, workspaceDir, outDir, options, summary);
    } catch (error) {
      console.error(`FAIL  ${pkg.name}: ${error.message}`);
      summary.failed.push(pkg.name);
    }
  }
}

function printSummary(summary, options) {
  console.log(
    `\nSummary: ${summary.published.length} published, ${summary.dryRun.length} dry-run, ${summary.failed.length} failed`,
  );
  if (summary.published.length > 0) {
    console.log(`  published: ${summary.published.join(', ')}`);
  }
  if (summary.failed.length > 0) {
    console.log(`  failed: ${summary.failed.join(', ')}`);
    return;
  }
  if (summary.published.length > 0) {
    console.log(
      `\nNext: node scripts/npm-trust-github.js --apply ${options.workspaces.join(
        ' ',
      )}`,
    );
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const repoRoot = await findRepoRoot();

  if (!options.dryRun) {
    const whoami = await run('npm', ['whoami']);
    if (whoami.code !== 0) {
      console.error("Not logged in to npm. Run 'npm login' first.");
      process.exit(1);
    }
    console.log(`npm user: ${whoami.stdout.trim()}`);
  }

  await execFile('git', ['fetch', '-q', 'origin'], { cwd: repoRoot });

  const worktree = join(repoRoot, '.worktrees', 'npm-first-publish');
  const outDir = await mkdtemp(join(tmpdir(), 'npm-first-publish-'));
  const summary = { published: [], dryRun: [], failed: [] };
  let cleanedUp = false;
  const cleanup = async () => {
    if (!cleanedUp) {
      cleanedUp = true;
      await removeWorktree(repoRoot, worktree);
      await rm(outDir, { recursive: true, force: true });
    }
  };
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      cleanup().finally(() => process.exit(130));
    });
  }

  try {
    await createWorktree(repoRoot, worktree, options.ref);
    console.log('Installing root dependencies');
    await runQuiet('yarn', ['install', '--immutable'], worktree);
    for (const workspace of options.workspaces) {
      try {
        await processWorkspace(workspace, worktree, outDir, options, summary);
      } catch (error) {
        console.error(`FAIL  ${workspace}: ${error.message}`);
        summary.failed.push(`workspace:${workspace}`);
      }
    }
  } finally {
    await cleanup();
  }

  printSummary(summary, options);
  process.exit(summary.failed.length === 0 ? 0 : 1);
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
