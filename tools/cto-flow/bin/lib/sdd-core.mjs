// SDD gate core shared by cto-flow (bin/lib/sdd-core.mjs) and cto-flow-gates (bin/sdd-core.mjs).
// The two copies must stay byte-identical: test/sdd-gates.test.mjs asserts it.
// Node 24, ESM, standard library only. git is spawned with execFileSync, never through a shell.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const EXEMPT_DIRS = ['docs', 'odd', 'spikes'];
export const HEARTBEAT_MAX_AGE_MS = 15 * 60 * 1000;
export const STOP_MESSAGE = 'Do not revert, stash or approve; tell the user what is waiting.';
const SETTINGS_FILES = ['.claude/settings.json', '.claude/settings.local.json'];

// ---------- git ----------

export function git(cwd, args, { raw = false } = {}) {
  const out = execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
  return raw ? out : out.replace(/\r?\n$/, '');
}

export function tryGit(cwd, args, opts) {
  try {
    return git(cwd, args, opts);
  } catch {
    return null;
  }
}

// ---------- text and hashes ----------

export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
export const normalizeText = (text) => String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n');

// Text between <!-- sdd:informative --> and <!-- /sdd:informative --> (or the end) never enters the hash.
export function stripInformative(text) {
  return text.replace(/<!--\s*sdd:informative\s*-->[\s\S]*?(?:<!--\s*\/sdd:informative\s*-->|$)/g, '');
}

// Only the `## Risk...` sections of a feature design.md are normative.
function riskSections(text) {
  const out = [];
  let keep = false;
  for (const line of text.split('\n')) {
    if (/^##\s/.test(line)) keep = /^##\s+Risk\b/i.test(line);
    if (keep) out.push(line);
  }
  return out.join('\n');
}

export function normativeText(rel, text) {
  let t = stripInformative(normalizeText(text));
  if (/^docs\/specs\/[^/]+\/design\.md$/.test(rel)) t = riskSections(t);
  return `${t
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n+$/, '')}\n`;
}

export const normativeHash = (rel, text) => sha256(normativeText(rel, text));

// ---------- paths ----------

// realpath of the deepest existing ancestor plus the rest, so files that do not exist yet resolve too.
export function realpathLoose(p) {
  let cur = path.resolve(p);
  const tail = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(cur), ...tail);
    } catch {
      const parent = path.dirname(cur);
      if (parent === cur) return path.resolve(p);
      tail.unshift(path.basename(cur));
      cur = parent;
    }
  }
}

function existingDir(p) {
  let cur = path.resolve(p);
  for (;;) {
    try {
      if (fs.statSync(cur).isDirectory()) return cur;
    } catch {
      /* keep walking up */
    }
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
}

// The repository that contains `dir` (or the nearest existing ancestor of it), or null.
// One git call: hooks run on every tool call. In a repository without commits rev-parse fails on
// HEAD after printing the three paths, so the partial output is used.
export function repoAt(dir) {
  const start = dir && existingDir(dir);
  if (!start) return null;
  let out;
  try {
    out = git(start, ['rev-parse', '--show-toplevel', '--git-common-dir', '--git-dir', 'HEAD']);
  } catch (e) {
    out = String(e.stdout || '');
  }
  const [top, common, gitDir, head] = out.split(/\r?\n/);
  if (!top || !common || !gitDir) return null;
  const realGitDir = realpathLoose(path.resolve(start, gitDir));
  let branch = null;
  try {
    branch = /^ref:\s*refs\/heads\/(.+?)\s*$/m.exec(fs.readFileSync(path.join(realGitDir, 'HEAD'), 'utf8'))?.[1] ?? null;
  } catch {
    branch = null;
  }
  return {
    top: realpathLoose(top),
    commonDir: realpathLoose(path.resolve(start, common)),
    gitDir: realGitDir,
    branch,
    head: /^[0-9a-f]{40,64}$/.test(head || '') ? head : null,
  };
}

// Repository-relative path with forward slashes, or null when `file` is outside the repository.
export function relInRepo(repo, file, cwd) {
  const abs = realpathLoose(path.resolve(cwd || repo.top, file));
  const rel = path.relative(repo.top, abs);
  if (!rel || rel.split(path.sep)[0] === '..' || path.isAbsolute(rel)) return null; // `..evil.mjs` is inside
  return rel.split(path.sep).join('/');
}

export function isExempt(rel) {
  const first = rel.split('/')[0];
  return EXEMPT_DIRS.some((d) => (process.platform === 'win32' ? d === first.toLowerCase() : d === first));
}

// ---------- gates (docs/specs/<feature>/sdd.json) ----------

export function listGates(top) {
  const root = path.join(top, 'docs', 'specs');
  let dirs = [];
  try {
    dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch {
    return [];
  }
  const gates = [];
  for (const d of dirs) {
    const file = path.join(root, d.name, 'sdd.json');
    if (!fs.existsSync(file)) continue;
    try {
      gates.push({ feature: d.name, dir: path.join(root, d.name), file, sdd: JSON.parse(fs.readFileSync(file, 'utf8')) });
    } catch {
      gates.push({ feature: d.name, dir: path.join(root, d.name), file, sdd: null, corrupt: true });
    }
  }
  return gates;
}

const isOpen = (g) => g.corrupt || g.sdd?.status === 'open';
const approvalsOf = (g) => (Array.isArray(g.sdd?.approvals) ? g.sdd.approvals : []);

// The open gate that owns the current branch. A corrupt sdd.json fails closed. `_project` owns
// every branch until its first approval (A1), then only its own branch, like any feature.
export function owningGate(repo) {
  const open = listGates(repo.top).filter(isOpen);
  return (
    open.find((g) => g.corrupt) ||
    open.find((g) => g.feature === '_project' && approvalsOf(g).length === 0) ||
    open.find((g) => repo.branch && g.sdd.branch === repo.branch) ||
    null
  );
}

// The files whose normative text an approval fixes, repository-relative and sorted.
export function specFiles(top, feature) {
  if (feature !== '_project') return [`docs/specs/${feature}/requirements.md`, `docs/specs/${feature}/design.md`];
  const files = ['docs/architecture/README.md', 'docs/security/threat-model.md', 'docs/specs/_project/requirements.md', 'docs/specs/_project/design.md'];
  for (const dir of ['docs/modules', 'docs/adr']) {
    try {
      for (const f of fs.readdirSync(path.join(top, dir))) if (f.endsWith('.md')) files.push(`${dir}/${f}`);
    } catch {
      /* folder not written yet */
    }
  }
  return files.filter((f) => fs.existsSync(path.join(top, f))).sort();
}

// draft (no approval), stale (normative text changed since the last approval), approved, or corrupt.
export function gateState(repo, gate) {
  if (gate.corrupt) return { state: 'corrupt', changed: [] };
  const last = approvalsOf(gate).at(-1);
  if (!last) return { state: 'draft', changed: [] };
  const approved = last.files || {};
  const current = specFiles(repo.top, gate.feature);
  const changed = [];
  for (const rel of current) {
    let text;
    try {
      text = fs.readFileSync(path.join(repo.top, rel), 'utf8');
    } catch {
      changed.push(rel); // a missing or unreadable spec file fails closed: stale, never a crash
      continue;
    }
    if (approved[rel]?.normative_sha256 !== normativeHash(rel, text)) changed.push(rel);
  }
  for (const rel of Object.keys(approved)) if (!current.includes(rel)) changed.push(rel);
  return changed.length ? { state: 'stale', changed, approval: last } : { state: 'approved', changed, approval: last };
}

export const blocksCode = (state) => state !== 'approved';

// ---------- local state: <git-common-dir>/cto-flow/ ----------

export const stateDir = (repo) => path.join(repo.commonDir, 'cto-flow');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeHeartbeat(repo, extra = {}) {
  writeJson(path.join(stateDir(repo), 'heartbeat.json'), { at: new Date().toISOString(), worktree: repo.top, ...extra });
}

export function heartbeatAgeMs(repo, now = Date.now()) {
  const hb = readJson(path.join(stateDir(repo), 'heartbeat.json'), null);
  const at = hb && Date.parse(hb.at);
  return Number.isFinite(at) ? now - at : Infinity;
}

export const heartbeatFresh = (repo, now) => heartbeatAgeMs(repo, now) <= HEARTBEAT_MAX_AGE_MS;

// ---------- settings: is cto-flow-gates enabled? ----------

// 'on' | 'off' | 'absent' | 'broken' for one Claude Code settings file text (null = no file).
export function gatesFlag(text) {
  if (text == null) return 'absent';
  let json;
  try {
    json = JSON.parse(normalizeText(text));
  } catch {
    return 'broken';
  }
  const plugins = json && typeof json.enabledPlugins === 'object' && json.enabledPlugins ? json.enabledPlugins : {};
  const values = Object.entries(plugins)
    .filter(([k]) => k === 'cto-flow-gates' || k.startsWith('cto-flow-gates@'))
    .map(([, v]) => v);
  if (values.includes(true)) return 'on';
  if (values.length) return 'off';
  return 'absent';
}

// True when going from `before` to `after` removes or disables the gates.
export const disablesGates = (before, after) => (before === 'on' && after !== 'on') || (after === 'off' && before !== 'off');

function readMaybe(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

export const settingsFlags = (top) => Object.fromEntries(SETTINGS_FILES.map((rel) => [rel, gatesFlag(readMaybe(path.join(top, rel)))]));

export function settingsDisabled(beforeFlags = {}, afterFlags = {}) {
  return SETTINGS_FILES.filter((rel) => disablesGates(beforeFlags[rel] ?? 'absent', afterFlags[rel] ?? 'absent'));
}

// ---------- H2 baseline: uncommitted files and HEAD when the gate was opened or approved ----------

function fileHash(file) {
  try {
    return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  } catch {
    return 'missing';
  }
}

// { rel: content-hash } of every changed or untracked (not ignored) file.
export function dirtyFiles(repo) {
  const out = git(repo.top, ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { raw: true });
  const parts = out.split('\0');
  const dirty = {};
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    const rel = entry.slice(3);
    dirty[rel] = fileHash(path.join(repo.top, rel));
    if (xy[0] === 'R' || xy[0] === 'C') i++; // the next part is the rename source
  }
  return dirty;
}

export const snapshot = (repo) => ({ at: new Date().toISOString(), head: repo.head, dirty: dirtyFiles(repo), settings: settingsFlags(repo.top) });

const baselineFile = (repo) => path.join(stateDir(repo), 'h2-baseline.json');

export function readBaseline(repo, feature) {
  return readJson(baselineFile(repo), {})[`${repo.top}::${feature}`] || null;
}

export function writeBaseline(repo, feature, snap = snapshot(repo)) {
  const all = readJson(baselineFile(repo), {});
  all[`${repo.top}::${feature}`] = snap;
  writeJson(baselineFile(repo), all);
}

// Non-exempt paths changed since the baseline: new or edited uncommitted files, pre-existing
// changes that were reverted, and files committed since the baseline HEAD.
export function changesSinceBaseline(repo, baseline) {
  const base = baseline || { head: null, dirty: {} };
  const now = dirtyFiles(repo);
  const changed = new Set();
  for (const [rel, h] of Object.entries(now)) if (!isExempt(rel) && base.dirty[rel] !== h) changed.add(rel);
  for (const rel of Object.keys(base.dirty)) if (!isExempt(rel) && !(rel in now)) changed.add(rel);
  if (base.head && repo.head && base.head !== repo.head) {
    const diff = tryGit(repo.top, ['diff', '--name-only', '-z', base.head, repo.head], { raw: true });
    if (diff === null) changed.add('(history rewritten since the baseline)');
    else for (const rel of diff.split('\0').filter(Boolean)) if (!isExempt(rel)) changed.add(rel);
  }
  return [...changed].sort();
}
