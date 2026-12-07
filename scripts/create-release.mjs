import { execFileSync } from 'node:child_process';

const raw = process.env.PUBLISHED_PACKAGES;

if (!raw) {
  process.exit(0);
}

const packages = JSON.parse(raw);

if (!Array.isArray(packages) || packages.length === 0) {
  process.exit(0);
}

for (const pkg of packages) {
  if (typeof pkg?.name !== 'string' || typeof pkg?.version !== 'string') {
    throw new Error(`Unexpected published package entry: ${JSON.stringify(pkg)}`);
  }

  const tag = `${pkg.name}@${pkg.version}`;
  execFileSync(
    'gh',
    ['release', 'create', tag, '--title', `${pkg.name} ${pkg.version}`, '--generate-notes'],
    {
      stdio: 'inherit',
    },
  );
}
