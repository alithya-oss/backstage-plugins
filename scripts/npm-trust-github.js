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
import { readFile } from 'node:fs/promises';
import { resolve as resolvePath } from 'node:path';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);

const SCOPE = '@alithya-oss/';
const WORKSPACE_PATTERN = /^[a-z0-9-]+$/;
const REPO_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const WORKFLOW_FILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*\.ya?ml$/;
const ENVIRONMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_. -]*$/;

const USAGE = `Authorise this repository's GitHub Actions release workflow as an npm
trusted publisher (OIDC) for every published ${SCOPE}* package.

Usage:
  node scripts/npm-trust-github.js [--apply] [--file release.yml]
                                   [--repo owner/repo] [--env name]
                                   [workspace ...]

Options:
  --apply        Make the changes. Without it the script only reports them.
  --file <name>  Workflow file under .github/workflows (default: release.yml).
  --repo <slug>  GitHub repository (default: alithya-oss/backstage-plugins).
  --env <name>   Restrict the trust to a GitHub environment.
  -h, --help     Show this help.

Pass workspace names (e.g. aws changelog) to limit the scope.

Requirements: npm >= 11.10 (\`npm trust\`) and, with --apply, \`npm login\` as a
user with publish rights on the ${SCOPE.slice(0, -1)} scope. npm may ask for a
one-time password or browser confirmation for each package.
`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

function parseArgs(argv) {
  const options = {
    apply: false,
    file: 'release.yml',
    repo: 'alithya-oss/backstage-plugins',
    env: undefined,
    workspaces: [],
  };
  const takeValue = (flag, index) => {
    const value = argv[index + 1];
    if (value === undefined) {
      fail(`Option ${flag} needs a value.\n\n${USAGE}`);
    }
    return value;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        console.log(USAGE);
        process.exit(0);
        break;
      case '--apply':
        options.apply = true;
        break;
      case '--file':
        options.file = takeValue(arg, i++);
        break;
      case '--repo':
        options.repo = takeValue(arg, i++);
        break;
      case '--env':
        options.env = takeValue(arg, i++);
        break;
      default:
        if (arg.startsWith('-')) {
          fail(`Unknown option: ${arg}\n\n${USAGE}`);
        }
        options.workspaces.push(arg);
    }
  }

  if (!WORKFLOW_FILE_PATTERN.test(options.file)) {
    fail(
      `Invalid --file "${options.file}": expected a name ending in .yml or .yaml.`,
    );
  }
  if (!REPO_PATTERN.test(options.repo)) {
    fail(`Invalid --repo "${options.repo}": expected owner/name.`);
  }
  if (options.env !== undefined && !ENVIRONMENT_PATTERN.test(options.env)) {
    fail(`Invalid --env "${options.env}".`);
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
      maxBuffer: 16 * 1024 * 1024,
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

/** Runs a command with inherited stdio so npm can prompt for OTP. */
function runInteractive(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', code => resolve(code ?? 1));
  });
}

async function findRepoRoot() {
  const { stdout } = await execFile('git', ['rev-parse', '--show-toplevel']);
  return stdout.trim();
}

/**
 * Publishable packages: workspaces/<ws>/{plugins,packages}/<dir>/package.json
 * in the scope that are not private, optionally limited to some workspaces.
 */
async function listPackages(repoRoot, workspaces) {
  const { stdout } = await execFile(
    'git',
    [
      'ls-files',
      'workspaces/*/plugins/*/package.json',
      'workspaces/*/packages/*/package.json',
    ],
    { cwd: repoRoot },
  );
  const names = new Set();
  for (const manifest of stdout.split('\n').filter(Boolean)) {
    const workspace = manifest.split('/')[1];
    if (workspaces.length > 0 && !workspaces.includes(workspace)) {
      continue;
    }
    const pkg = JSON.parse(
      await readFile(resolvePath(repoRoot, manifest), 'utf8'),
    );
    if (!pkg.private && pkg.name?.startsWith(SCOPE)) {
      names.add(pkg.name);
    }
  }
  return [...names].sort();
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

/** Returns true/false, or undefined when the trust list cannot be read. */
async function alreadyTrusts(name, repo, file) {
  const result = await run('npm', ['trust', 'list', name, '--json']);
  if (result.code !== 0) {
    return undefined;
  }
  let list;
  try {
    list = JSON.parse(result.stdout || '[]');
  } catch {
    return undefined;
  }
  if (!Array.isArray(list)) {
    list = list.trustedPublishers ?? list.items ?? [list];
  }
  return list.some(entry => {
    const text = JSON.stringify(entry);
    return text.includes(repo) && text.includes(file);
  });
}

function trustArgs(name, { file, repo, env }) {
  const args = [
    'trust',
    'github',
    name,
    '--file',
    file,
    '--repo',
    repo,
    '--allow-publish',
    '--yes',
  ];
  if (env) {
    args.push('--env', env);
  }
  return args;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const repoRoot = await findRepoRoot();

  const trustHelp = await run('npm', ['trust', '--help']);
  if (trustHelp.code !== 0) {
    const { stdout } = await execFile('npm', ['--version']);
    console.error(
      `npm ${stdout.trim()} has no 'npm trust' command; upgrade to npm >= 11.10.`,
    );
    process.exit(1);
  }

  const whoami = await run('npm', ['whoami']);
  const npmUser = whoami.code === 0 ? whoami.stdout.trim() : undefined;
  if (!npmUser && options.apply) {
    console.error("Not logged in to npm. Run 'npm login' first.");
    process.exit(1);
  }

  const packages = await listPackages(repoRoot, options.workspaces);
  console.log(`npm user: ${npmUser ?? '(not logged in)'}`);
  console.log(
    `Trusted publisher: github ${options.repo} .github/workflows/${options.file}${ 
      options.env ? ` (environment ${options.env})` : ''}`,
  );
  console.log(
    `Mode: ${
      options.apply ? 'apply' : 'dry run (pass --apply to make changes)'
    }`,
  );
  if (!npmUser) {
    console.log(
      'Not logged in: existing trust settings cannot be checked, every package is listed as TODO.',
    );
  }
  console.log(`Packages found: ${packages.length}\n`);

  const result = { created: [], configured: [], missing: [], failed: [] };
  for (const name of packages) {
    try {
      await processPackage(name, options, npmUser !== undefined, result);
    } catch (error) {
      console.error(`FAIL  ${name}: ${error.message}`);
      result.failed.push(name);
    }
  }

  console.log(
    `\nSummary: ${result.created.length} created, ${result.configured.length} already configured, ` +
      `${result.missing.length} not on npm, ${result.failed.length} failed`,
  );
  if (result.missing.length > 0) {
    console.log(
      'Not on npm yet (run scripts/npm-first-publish.js, then rerun):',
    );
    for (const name of result.missing) {
      console.log(`  ${name}`);
    }
  }
  process.exit(result.failed.length === 0 ? 0 : 1);
}

async function processPackage(name, options, canReadTrust, result) {
  // Trusted publishing can only be configured on a package that exists.
  if (!(await isOnNpm(name))) {
    console.log(`SKIP  ${name}: not on npm yet (needs a first publish)`);
    result.missing.push(name);
    return;
  }
  if (canReadTrust && (await alreadyTrusts(name, options.repo, options.file))) {
    console.log(
      `OK    ${name}: already trusts ${options.repo} ${options.file}`,
    );
    result.configured.push(name);
    return;
  }

  const args = trustArgs(name, options);
  if (!options.apply) {
    console.log(`TODO  ${name}: npm ${args.join(' ')}`);
    return;
  }
  if ((await runInteractive('npm', args)) === 0) {
    console.log(`DONE  ${name}`);
    result.created.push(name);
  } else {
    console.error(`FAIL  ${name}`);
    result.failed.push(name);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
