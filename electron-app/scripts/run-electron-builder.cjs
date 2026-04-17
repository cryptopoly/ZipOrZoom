#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const projectDir = path.resolve(__dirname, '..');
const envFiles = [
  path.join(projectDir, 'env.local'),
  path.join(projectDir, '.env.local'),
];

for (const envFile of envFiles) {
  if (!fs.existsSync(envFile)) {
    continue;
  }

  const fileContents = fs.readFileSync(envFile, 'utf8');
  const parsed = parseEnvFile(fileContents);

  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  console.log(`Loaded environment from ${path.relative(projectDir, envFile)}`);
  break;
}

const binaryName = process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder';
const binaryPath = path.join(projectDir, 'node_modules', '.bin', binaryName);
const cliArgs = process.argv.slice(2);

if (shouldInjectMacNotaryTeamId(cliArgs) && process.env.APPLE_TEAM_ID) {
  cliArgs.push(`--config.mac.notarize.teamId=${process.env.APPLE_TEAM_ID}`);
}

const result = spawnSync(binaryPath, cliArgs, {
  cwd: projectDir,
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 0);

function parseEnvFile(contents) {
  const env = {};

  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const match = rawLine.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) {
      continue;
    }

    const [, key, rawValue] = match;
    let value = rawValue.trim();

    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1)
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }

    env[key] = value;
  }

  return env;
}

function shouldInjectMacNotaryTeamId(args) {
  if (args.some(arg => arg.startsWith('--config.mac.notarize.teamId='))) {
    return false;
  }

  if (args.length === 0) {
    return true;
  }

  return args.some(arg => ['-m', '--mac', '--macos'].includes(arg));
}
