#!/usr/bin/env node
/**
 * Safe single-file Git commit, push, and remote verification helper.
 *
 * Enforces:
 * - Feature/development branch only (blocks direct commits/pushes to main/master)
 * - Strictly ONE file per commit (`git add -- <file>` + `git commit --only -- <file>`)
 * - Forbidden file/path guard (.env*, node_modules, dist, .astro, .vercel, *.log)
 * - Content secret scan (private keys, JWTs, API tokens, real Supabase keys)
 * - Real-time commit timestamps (never backdates)
 * - Retry-safe individual push + `git ls-remote` verification
 *
 * Usage:
 *   node scripts/commit-push-file.mjs --file <path> --message "<commit msg>"
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROTECTED_BRANCHES = new Set(['main', 'master']);

const FORBIDDEN_PATTERNS = [
  /^\.env($|\.(?!example$))/i,
  /^node_modules\//,
  /^dist\//,
  /^\.astro\//,
  /^\.vercel\//,
  /^\.git\//,
  /\.log$/i,
  /\.DS_Store$/i,
  /^coverage\//,
  /^test-results\//,
];

const SECRET_PATTERNS = [
  { name: 'PEM private key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { name: 'Supabase secret key', re: /\bsb_secret_[A-Za-z0-9_-]{20,}/ },
  { name: 'JWT token', re: /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub PAT', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/ },
  { name: 'Resend API key', re: /\bre_[A-Za-z0-9_]{24,}\b/ },
  { name: 'Hardcoded SUPABASE_SERVICE_ROLE_KEY value', re: /SUPABASE_SERVICE_ROLE_KEY\s*=\s*['"]?(?!your_|\$|process\.|import\.)[A-Za-z0-9._-]{25,}/ },
];

const BINARY_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.ttf', '.otf', '.woff2', '.mp4', '.ico', '.pdf']);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--file') out.file = argv[++i];
    else if (token === '--message' || token === '-m') out.message = argv[++i];
    else if (token === '--dry-run') out.dryRun = true;
    else if (token === '--no-push') out.noPush = true;
  }
  return out;
}

function git(args, opts = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  }).trim();
}

function fail(msg) {
  console.error(`[commit-push-file] ERROR: ${msg}`);
  process.exit(1);
}

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function scanSecrets(absPath, relPath) {
  if (!fs.existsSync(absPath)) return;
  const ext = path.extname(relPath).toLowerCase();
  if (BINARY_EXTS.has(ext)) return;
  const stat = fs.statSync(absPath);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return;
  const content = fs.readFileSync(absPath, 'utf8');
  for (const { name, re } of SECRET_PATTERNS) {
    if (re.test(content)) {
      fail(`Potential secret (${name}) detected in "${relPath}". Commit aborted.`);
    }
  }
}

const args = parseArgs(process.argv.slice(2));
if (!args.file || !args.message) {
  fail('Usage: node scripts/commit-push-file.mjs --file <path> --message "<message>" [--dry-run] [--no-push]');
}

const repoRoot = git(['rev-parse', '--show-toplevel']);
const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
if (PROTECTED_BRANCHES.has(branch)) {
  fail(`Refusing to commit/push directly on protected branch "${branch}". Switch to a feature branch.`);
}

const absTarget = path.resolve(repoRoot, args.file);
const relPath = path.relative(repoRoot, absTarget).split(path.sep).join('/');
if (!relPath || relPath.startsWith('..')) {
  fail(`File "${args.file}" is outside repository root.`);
}

for (const pat of FORBIDDEN_PATTERNS) {
  if (pat.test(relPath)) {
    fail(`File "${relPath}" matches forbidden path pattern ${pat}.`);
  }
}

scanSecrets(absTarget, relPath);

const statusOut = git(['status', '--porcelain', '--', relPath]);
if (!statusOut) {
  console.log(`[commit-push-file] SKIP (no changes): ${relPath}`);
  process.exit(0);
}

if (args.dryRun) {
  console.log(`[commit-push-file] DRY_RUN ok: branch=${branch} file=${relPath} msg="${args.message}"`);
  process.exit(0);
}

// Stage ONLY the single target file (works for create, modify, and delete)
if (fs.existsSync(absTarget)) {
  git(['add', '--', relPath]);
} else {
  git(['rm', '--cached', '--ignore-unmatch', '--', relPath]);
  // Ensure deletion of tracked file is staged cleanly
  try {
    git(['add', '-u', '--', relPath]);
  } catch {
    // ignore if untracked & deleted
  }
}

const stagedFiles = git(['diff', '--cached', '--name-only', '--', relPath])
  .split('\n')
  .map((s) => s.trim())
  .filter(Boolean);

if (stagedFiles.length !== 1 || stagedFiles[0] !== relPath) {
  fail(`Expected exactly "${relPath}" staged, got: ${JSON.stringify(stagedFiles)}`);
}

// Commit strictly this single file using real-time timestamp (no --date override)
git(['commit', '--only', '-m', args.message, '--', relPath]);

const commitSha = git(['rev-parse', 'HEAD']);
const committedFiles = git(['diff-tree', '--no-commit-id', '--name-only', '-r', commitSha])
  .split('\n')
  .map((s) => s.trim())
  .filter(Boolean);

if (committedFiles.length !== 1 || committedFiles[0] !== relPath) {
  fail(`Commit ${commitSha} touched unexpected files: ${JSON.stringify(committedFiles)}`);
}

if (args.noPush) {
  console.log(`[commit-push-file] COMMIT_ONLY sha=${commitSha} branch=${branch} file=${relPath}`);
  process.exit(0);
}

let pushed = false;
let lastErr = '';
for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    git(['push', 'origin', `HEAD:refs/heads/${branch}`]);
    pushed = true;
    break;
  } catch (err) {
    lastErr = err instanceof Error ? err.message : String(err);
    if (attempt < 3) sleepMs(1500 * attempt);
  }
}

if (!pushed) {
  fail(`Commit ${commitSha} preserved locally, but push failed after 3 attempts: ${lastErr}`);
}

const remoteLine = git(['ls-remote', 'origin', `refs/heads/${branch}`]);
const remoteSha = remoteLine.split(/\s+/)[0] || '';
if (remoteSha !== commitSha) {
  fail(`Remote verification mismatch for ${branch}: local=${commitSha} remote=${remoteSha}`);
}

const isoTime = git(['show', '-s', '--format=%cI', commitSha]);
console.log(`[commit-push-file] OK sha=${commitSha.slice(0, 7)} full=${commitSha} time=${isoTime} branch=${branch} file=${relPath} remote=verified`);
