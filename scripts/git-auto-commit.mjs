#!/usr/bin/env node
/**
 * Sequential filesystem watcher for local one-file-one-commit-one-push automation.
 *
 * Designed for ongoing interactive editing sessions:
 * - Recursive fs.watch with atomic-save debounce (450 ms)
 * - Sequential FIFO queue (never runs concurrent git commit/push operations)
 * - Re-queues files edited while an earlier commit/push is in flight
 * - Ignores .git, node_modules, dist, .astro, .vercel, .env* (except .env.example), *.log,
 *   and docs/development-change-log.md to prevent infinite loops
 *
 * Usage:
 *   node scripts/git-auto-commit.mjs [--dry-run] [--no-push]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DEBOUNCE_MS = 450;
const DRY_RUN = process.argv.includes('--dry-run');
const NO_PUSH = process.argv.includes('--no-push');

const IGNORED_PATTERNS = [
  /^\.git(\/|$)/,
  /^node_modules(\/|$)/,
  /^dist(\/|$)/,
  /^\.astro(\/|$)/,
  /^\.vercel(\/|$)/,
  /^\.env($|\.(?!example$))/i,
  /\.log$/i,
  /\.swp$/i,
  /\.swo$/i,
  /~$/,
  /^\.DS_Store$/i,
  /^docs\/development-change-log\.md$/,
  /^coverage(\/|$)/,
];

const repoRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const helperPath = path.join(repoRoot, 'scripts', 'commit-push-file.mjs');

const pendingTimers = new Map();
const queue = [];
const queuedSet = new Set();
let processing = false;
const dirtyDuringRun = new Set();
let currentFile = null;

function shouldIgnore(relPath) {
  if (!relPath) return true;
  return IGNORED_PATTERNS.some((re) => re.test(relPath));
}

function enqueue(relPath) {
  if (shouldIgnore(relPath)) return;
  if (currentFile === relPath) {
    dirtyDuringRun.add(relPath);
    return;
  }
  if (queuedSet.has(relPath)) return;
  queuedSet.add(relPath);
  queue.push(relPath);
  drainQueue();
}

function scheduleFile(rawName) {
  if (!rawName) return;
  const relPath = String(rawName).split(path.sep).join('/');
  if (shouldIgnore(relPath)) return;

  const existing = pendingTimers.get(relPath);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    pendingTimers.delete(relPath);
    enqueue(relPath);
  }, DEBOUNCE_MS);
  pendingTimers.set(relPath, timer);
}

function buildAutoMessage(relPath) {
  const abs = path.join(repoRoot, relPath);
  const verb = fs.existsSync(abs) ? 'chore' : 'chore(remove)';
  return `${verb}: update ${relPath}`;
}

function drainQueue() {
  if (processing) return;
  processing = true;

  while (queue.length > 0) {
    const file = queue.shift();
    queuedSet.delete(file);
    currentFile = file;

    const cliArgs = [helperPath, '--file', file, '--message', buildAutoMessage(file)];
    if (DRY_RUN) cliArgs.push('--dry-run');
    if (NO_PUSH) cliArgs.push('--no-push');

    try {
      const output = execFileSync(process.execPath, cliArgs, {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
      if (output) console.log(output);
    } catch (err) {
      const stderr = err?.stderr ? String(err.stderr).trim() : String(err);
      console.error(`[git-auto-commit] Failed on ${file}: ${stderr}`);
      // Stop queue on push/verification failure to preserve commit ordering
      currentFile = null;
      processing = false;
      return;
    }

    const modifiedAgain = dirtyDuringRun.has(file);
    dirtyDuringRun.delete(file);
    currentFile = null;
    if (modifiedAgain) {
      enqueue(file);
    }
  }

  processing = false;
}

console.log(
  `[git-auto-commit] Watching ${repoRoot} (dryRun=${DRY_RUN}, noPush=${NO_PUSH}). Press Ctrl+C to stop.`
);

const watcher = fs.watch(repoRoot, { recursive: true }, (_eventType, filename) => {
  scheduleFile(filename);
});

process.on('SIGINT', () => {
  watcher.close();
  process.exit(0);
});
