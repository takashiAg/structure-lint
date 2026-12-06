import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];

function walk(relative) {
  for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
    const child = `${relative}/${entry.name}`;
    if (entry.isDirectory()) {
      walk(child);
    } else if (/\.m?js$/.test(entry.name)) {
      files.push(child);
    }
  }
}

for (const directory of ['bin', 'src', 'test', 'scripts']) {
  walk(directory);
}

let failures = 0;

for (const file of files.sort()) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, file)], {
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    failures += 1;
    console.error(`syntax error: ${file}`);
    console.error(result.stderr.trimEnd());
  }
}

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const problems = [];

if (pkg.name !== '@takashiag/structure-lint') {
  problems.push(`package name changed: ${pkg.name}`);
}
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version ?? '')) {
  problems.push(`version is not semver: ${pkg.version}`);
}
if (pkg.type !== 'module') {
  problems.push('package must be ESM ("type": "module")');
}
if (pkg.engines?.node !== '>=20') {
  problems.push('engines.node must be ">=20"');
}

for (const [name, target] of Object.entries(pkg.bin ?? {})) {
  if (!existsSync(path.join(root, target))) {
    problems.push(`bin "${name}" points at missing file: ${target}`);
  }
}

const exportTarget = pkg.exports?.['.']?.import;
if (!exportTarget || !existsSync(path.join(root, exportTarget))) {
  problems.push(`exports["."].import is missing: ${exportTarget}`);
}
if (!pkg.types || !existsSync(path.join(root, pkg.types))) {
  problems.push(`types entry is missing: ${pkg.types}`);
}
for (const entry of pkg.files ?? []) {
  if (!existsSync(path.join(root, entry))) {
    problems.push(`files entry is missing: ${entry}`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`package: ${problem}`);
  }
  failures += problems.length;
}

if (failures > 0) {
  process.exitCode = 1;
} else {
  console.log(`lint: ${files.length} files parsed, package metadata ok`);
}
