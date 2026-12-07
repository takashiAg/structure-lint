#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import process from 'node:process';

import { CONFIG_FILENAMES, LayoutGuardError, checkLayout } from '../src/index.js';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const USAGE = `structure-lint ${packageJson.version}

Gitignore-style directory layout guard.

Usage:
  structure-lint check [options]
  structure-lint --help
  structure-lint --version

Options:
  --manifest <path>  Check exactly one config file instead of discovering nested
                     configs. Patterns are relative to that file.
  --root <path>      Scan root. Default: the current git worktree, then cwd.
  --json             Print the full result as JSON.
  --quiet            Print only warnings and errors.
  -h, --help         Show this help.
  --version          Show the version.

Config discovery:
  ${CONFIG_FILENAMES.join(', ')}
  One config per directory. Parent configs are evaluated first; a config in a
  subdirectory applies only to its own subtree.

Rules:
  "pattern" denies, "!pattern" re-allows. The default is allow. The last
  matching rule wins. "*" matches one segment, "**" matches descendants, and a
  trailing "/" marks a directory-only pattern.

Exit codes:
  0  no denied directories (warnings allowed)
  1  denied directories
  2  invalid usage, config or repository root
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
    manifest: undefined,
    root: undefined,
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
    } else if (argument.startsWith('-')) {
      fail(`unknown option: ${argument}`);
    } else {
      fail(`unexpected argument: ${argument}`);
    }
  }

  return options;
}

function printResult(result, { quiet }) {
  if (!quiet) {
    out('structure-lint');
    out(`  root: ${result.root}`);
    const names = result.configs.map((entry) => entry.name);
    out(`  configs: ${names.length}${names.length > 0 ? ` (${names.join(', ')})` : ''}`);
    out(
      `  scan: ${result.scan.source} (${result.scan.files} files, ${result.scan.directories} directories)`,
    );
    out(`  rules: ${result.rules.count}`);
  }

  for (const warning of result.warnings) {
    err(`warning: ${warning.message}`);
  }

  for (const error of result.errors) {
    err(`error: ${error.message}`);
  }

  if (!result.ok) {
    err('');
    err(`Layout check failed with ${result.errors.length} error(s).`);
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
