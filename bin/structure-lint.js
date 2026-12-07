#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import process from 'node:process';

import { DEFAULT_MANIFEST, LayoutGuardError, checkLayout } from '../src/index.js';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const USAGE = `structure-lint ${packageJson.version}

Allowlist-based repository directory layout guard.

Usage:
  structure-lint check [options]
  structure-lint --help
  structure-lint --version

Options:
  --manifest <path>  Manifest path, relative to the repository root.
                     Default: ${DEFAULT_MANIFEST}
  --root <path>      Repository root. Default: the current git worktree.
  --base <ref>       Git ref holding the previous manifest. Adds allowlist
                     changes and "declared at <ref>" hints. Default: BASE_SHA,
                     GITHUB_BASE_SHA, PR_BASE_SHA or GITHUB_BASE_REF when set.
  --json             Print the full result as JSON.
  --quiet            Print only warnings and errors.
  -h, --help         Show this help.
  --version          Show the version.

Exit codes:
  0  layout matches the manifest (warnings allowed)
  1  layout violations
  2  invalid usage, manifest or repository root
`;

const out = (line = '') => process.stdout.write(`${line}\n`);
const err = (line = '') => process.stderr.write(`${line}\n`);

function fail(message) {
  err(`error: ${message}`);
  err('Run structure-lint --help for usage.');
  process.exit(2);
}

// eslint-disable-next-line complexity -- legacy function; split in a follow-up.
function parseArguments(argv) {
  const options = {
    manifest: DEFAULT_MANIFEST,
    root: undefined,
    base: undefined,
    json: false,
    quiet: false,
  };

  const readValue = (argument, inlineValue, index) => {
    if (inlineValue !== undefined) {
      if (inlineValue === '') {
        fail(`${argument} requires a value.`);
      }
      return { value: inlineValue, nextIndex: index };
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('-')) {
      fail(`${argument} requires a value.`);
    }
    return { value, nextIndex: index + 1 };
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === '--json') {
      options.json = true;
    } else if (argument === '--quiet') {
      options.quiet = true;
    } else if (argument === '-h' || argument === '--help') {
      options.help = true;
    } else if (argument === '--version') {
      options.version = true;
    } else if (argument === '--manifest' || argument.startsWith('--manifest=')) {
      const inline = argument.startsWith('--manifest=')
        ? argument.slice('--manifest='.length)
        : undefined;
      const { value, nextIndex } = readValue('--manifest', inline, index);
      options.manifest = value;
      index = nextIndex;
    } else if (argument === '--root' || argument.startsWith('--root=')) {
      const inline = argument.startsWith('--root=') ? argument.slice('--root='.length) : undefined;
      const { value, nextIndex } = readValue('--root', inline, index);
      options.root = value;
      index = nextIndex;
    } else if (argument === '--base' || argument.startsWith('--base=')) {
      const inline = argument.startsWith('--base=') ? argument.slice('--base='.length) : undefined;
      const { value, nextIndex } = readValue('--base', inline, index);
      options.base = value;
      index = nextIndex;
    } else if (argument.startsWith('-')) {
      fail(`unknown option: ${argument}`);
    } else {
      fail(`unexpected argument: ${argument}`);
    }
  }

  return options;
}

function formatBase(base) {
  const short = base.sha.slice(0, 7);
  return `${base.ref} (${short})${base.bootstrap ? ', bootstrap' : ''}`;
}

function printResult(result, { quiet }) {
  if (!quiet) {
    out('structure-lint');
    out(`  root: ${result.root}`);
    out(`  manifest: ${result.manifest.name}`);
    out(
      `  scan: ${result.scan.source} (${result.scan.files} files, ${result.scan.directories} directories)`,
    );
    out(
      `  declared: ${result.declared.directories} directories, ${result.declared.rootFiles} root files`,
    );
    if (result.base) {
      out(`  base: ${formatBase(result.base)}`);
    }
  }

  for (const warning of result.warnings) {
    err(`warning: ${warning.message}`);
  }

  for (const error of result.errors) {
    err(`error: ${error.message}`);
  }

  if (!result.ok) {
    err('');
    err(`Layout check failed with ${result.errors.length} error(s). See ${result.manifest.name}.`);
    process.exitCode = 1;
    return;
  }

  if (!quiet) {
    out('');
    out('Layout check passed.');
  }
}

// eslint-disable-next-line complexity -- legacy function; split in a follow-up.
function main() {
  const argv = process.argv.slice(2);

  if (argv[0] === 'check') {
    argv.shift();
  } else if (argv[0] !== undefined && !argv[0].startsWith('-')) {
    fail(`unknown command: ${argv[0]}`);
  }

  const options = parseArguments(argv);

  if (options.help) {
    out(USAGE.trimEnd());
    return;
  }
  if (options.version) {
    out(packageJson.version);
    return;
  }

  let result;
  try {
    result = checkLayout({
      root: options.root,
      manifest: options.manifest,
      base: options.base,
    });
  } catch (error) {
    if (error instanceof LayoutGuardError) {
      err(`error: ${error.message}`);
      if (error.code) {
        err(`  code: ${error.code}`);
      }
      process.exit(2);
    }
    throw error;
  }

  if (options.json) {
    out(JSON.stringify(result, null, 2));
    process.exitCode = result.ok ? 0 : 1;
    return;
  }

  printResult(result, { quiet: options.quiet });
}

main();
