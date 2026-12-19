import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const mavenVersion = '3.9.9';
const mavenArchiveSha512 =
  'a555254d6b53d267965a3404ecb14e53c3827c09c3b94b5678835887ab404556bfaf78dcfe03ba76fa2508649dca8531c74bca4d5846513522404d48e8c4ac8b';
const mavenDownloadUrl = `https://archive.apache.org/dist/maven/maven-3/${mavenVersion}/binaries/apache-maven-${mavenVersion}-bin.tar.gz`;

function hasSystemMaven() {
  try {
    const out = execFileSync('mvn', ['--version'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString('utf8');
    return out.includes('Apache Maven');
  } catch {
    return false;
  }
}

async function ensureMavenInPath() {
  if (hasSystemMaven()) {
    return process.env.PATH ?? '';
  }

  const cacheDir = path.join(frontendDir, 'node_modules', '.cache', 'apache-maven');
  const extractedBinDir = path.join(cacheDir, `apache-maven-${mavenVersion}`, 'bin');
  const mvnExecutable = path.join(
    extractedBinDir,
    process.platform === 'win32' ? 'mvn.cmd' : 'mvn',
  );

  if (!fs.existsSync(mvnExecutable)) {
    fs.mkdirSync(cacheDir, { recursive: true });
    const tarballPath = path.join(cacheDir, `apache-maven-${mavenVersion}-bin.tar.gz`);

    console.log(`Apache Maven not found in PATH; downloading Apache Maven ${mavenVersion}...`);
    const response = await fetch(mavenDownloadUrl);
    if (!response.ok) {
      throw new Error(`Failed to download Apache Maven (${response.status} ${response.statusText})`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    const digest = createHash('sha512').update(buffer).digest('hex');
    if (digest !== mavenArchiveSha512) {
      throw new Error(`SHA-512 mismatch for Apache Maven ${mavenVersion}: got ${digest}`);
    }

    fs.writeFileSync(tarballPath, buffer);
    execFileSync('tar', ['-xzf', tarballPath, '-C', cacheDir], { stdio: 'inherit' });
    fs.rmSync(tarballPath, { force: true });
  }

  return `${extractedBinDir}${path.delimiter}${process.env.PATH ?? ''}`;
}

const pathWithMaven = await ensureMavenInPath();
const env = { ...process.env, PATH: pathWithMaven };

execSync('pnpm build', { cwd: frontendDir, stdio: 'inherit', env });
execSync('pnpm exec keycloakify build', { cwd: frontendDir, stdio: 'inherit', env });

const builtJarPath = path.join(frontendDir, 'dist_keycloak', 'qlac-keycloak-theme.jar');
if (!fs.existsSync(builtJarPath)) {
  throw new Error(`Expected built Keycloak theme JAR at ${builtJarPath}`);
}

const targetProvidersDir = path.resolve(
  frontendDir,
  '..',
  'QLAC.AppHost',
  'keycloak',
  'providers',
);
fs.mkdirSync(targetProvidersDir, { recursive: true });
const targetJarPath = path.join(targetProvidersDir, 'qlac-keycloak-theme.jar');
fs.copyFileSync(builtJarPath, targetJarPath);
console.log(`Copied Keycloakify theme JAR -> ${targetJarPath}`);
