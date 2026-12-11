// sdd.mjs subcommands. Each returns an exit code and writes through `out` (stdout lines).
// approveCore and waiveCore hold the approval logic; only the CLI wraps them with the
// interactive-terminal rules, and no flag or env var bypasses those rules.
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  gateState,
  git,
  heartbeatAgeMs,
  heartbeatFresh,
  isExempt,
  listGates,
  normalizeText,
  normativeHash,
  normativeText,
  owningGate,
  readBaseline,
  repoAt,
  sha256,
  specFiles,
  stateDir,
  tryGit,
  writeBaseline,
} from './sdd-core.mjs';
import { buildMatrix, parseVerifyRows, rowCell, rowsPass, runBase, runMutation, runProbes, runTests, verifyField } from './sdd-evidence.mjs';
import { deltaErrors, formatBlock, isMerged, lintSpec, mergeCapability, mirrorBody, mirrorSha, parseLedgerSpecs, parseRequirements, undeclaredRiskPaths } from './sdd-spec.mjs';

export class SddError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

export const SDD_MJS = fileURLToPath(new URL('../sdd.mjs', import.meta.url));
const PLUGIN_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TEMPLATES = path.join(PLUGIN_ROOT, 'templates', 'specs');
export const ENABLE_GATES = 'claude plugin install cto-flow-gates@cto-josu --scope project';
export const ADVISORY_NOTE = 'Enforcement: advisory. Without CI, sdd-check runs only on this machine and does not block the merge.';
export const ROUTING_MARKER = '## Método: ODD primero; SDD y arranques a pedido';
export const ODD_ANCHORS = ['Organic Driven Development (ODD)', 'odd/tasks/<feature-name>.md', 'odd/<feature-name>/tasks', '## Specs', '## Log', 'Risk: item N', 'test-first'];
const MAX_VERIFIER_RUNS = 2;
const DIFF_LIMIT = 300 * 1024;

export function checkerVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version || 'unknown';
  } catch {
    return 'unknown';
  }
}

// PowerShell-safe quoting: double quotes unless the path has characters PowerShell expands there.
export const psQuote = (p) => (/[`$"]/.test(p) ? `'${p.replace(/'/g, "''")}'` : `"${p}"`);
export const humanCommand = (sub, ...args) => `node ${psQuote(SDD_MJS)} ${[sub, ...args].join(' ')}`;

// ---------- helpers ----------

function validFeature(f) {
  if (!f || !/^(_project|[a-z0-9][a-z0-9-]*)$/.test(f)) throw new SddError(`invalid feature name "${f ?? ''}": use lowercase letters, digits and dashes, or _project`, 2);
}

function needRepo(cwd) {
  const repo = repoAt(cwd);
  if (!repo) throw new SddError('not inside a git repository');
  return repo;
}

const specRel = (feature, name) => `docs/specs/${feature}/${name}`;

function readRel(repo, rel) {
  try {
    return fs.readFileSync(path.join(repo.top, rel), 'utf8');
  } catch {
    return null;
  }
}

function loadGate(repo, feature) {
  const file = path.join(repo.top, 'docs', 'specs', feature, 'sdd.json');
  if (!fs.existsSync(file)) throw new SddError(`docs/specs/${feature}/sdd.json not found: run init first`);
  try {
    return { feature, dir: path.dirname(file), file, sdd: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    throw new SddError(`docs/specs/${feature}/sdd.json is not valid JSON: restore it from git, never edit it by hand`);
  }
}

const saveSdd = (gate) => fs.writeFileSync(gate.file, `${JSON.stringify(gate.sdd, null, 2)}\n`);
const approvals = (gate) => (Array.isArray(gate.sdd.approvals) ? gate.sdd.approvals : []);

// origin/HEAD when there is a remote; otherwise init.defaultBranch, main or master, whichever exists.
function defaultBranch(repo) {
  const configured = tryGit(repo.top, ['config', '--get', 'init.defaultBranch']);
  const candidates = [configured, 'main', 'master'].filter(Boolean);
  const refs = tryGit(repo.top, ['for-each-ref', '--format=%(refname)%09%(symref)', 'refs/remotes/origin/HEAD', ...candidates.map((b) => `refs/heads/${b}`)]) || '';
  const origin = /^refs\/remotes\/origin\/HEAD\trefs\/remotes\/origin\/(.+)$/m.exec(refs);
  if (origin) return origin[1].trim();
  return candidates.find((b) => refs.split(/\r?\n/).some((l) => l.startsWith(`refs/heads/${b}\t`))) || configured || 'main';
}

const NON_CODE = /^(\.[^/]+|\.github\/.+|\.claude\/.+|(README|LICENSE|LICENCE|CHANGELOG|CONTRIBUTING|CLAUDE|AGENTS|SECURITY|CODE_OF_CONDUCT)(\.[\w.-]+)?)$/i;

function hasSourceCode(repo) {
  const files = (tryGit(repo.top, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { raw: true }) || '').split('\0').filter(Boolean);
  return files.some((rel) => !isExempt(rel) && !NON_CODE.test(rel));
}

function detectEnforcement(top) {
  const dir = path.join(top, '.github', 'workflows');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => /\.ya?ml$/i.test(f));
  } catch {
    return 'advisory';
  }
  return files.some((f) => /sdd\.mjs["']?\s+(check|ci)\b|sdd-check/.test(fs.readFileSync(path.join(dir, f), 'utf8'))) ? 'ci' : 'advisory';
}

function engramProject(repo) {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(repo.top, 'docs', 'process', 'flow.config.json'), 'utf8'));
    if (cfg.engram_project) return cfg.engram_project;
  } catch {
    /* no flow config */
  }
  return path.basename(repo.top);
}

function dirtyCode(repo) {
  const out = git(repo.top, ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { raw: true }).split('\0');
  const paths = [];
  for (let i = 0; i < out.length; i++) {
    if (out[i].length < 4) continue;
    const rel = out[i].slice(3);
    if (!isExempt(rel)) paths.push(rel);
    if (out[i][0] === 'R' || out[i][0] === 'C') i++;
  }
  return paths;
}

// Hash of HEAD's tree without the exempt folders: the code state the evidence speaks for.
export function codeFingerprint(repo, rev = 'HEAD') {
  const lines = git(repo.top, ['ls-tree', '-r', '-z', '--full-tree', rev], { raw: true })
    .split('\0')
    .filter((l) => l && !isExempt(l.slice(l.indexOf('\t') + 1)))
    .sort();
  return sha256(lines.join('\n'));
}

function identity(repo) {
  return { name: tryGit(repo.top, ['config', 'user.name']) || '', email: tryGit(repo.top, ['config', 'user.email']) || '' };
}

function commitPaths(repo, rels, message) {
  const existing = rels.filter((r) => fs.existsSync(path.join(repo.top, r)));
  if (!existing.length) return false;
  git(repo.top, ['add', '--', ...existing]);
  const staged = git(repo.top, ['diff', '--cached', '--name-only', '--', ...existing]);
  if (!staged) return false;
  git(repo.top, ['commit', '-q', '-m', message, '--', ...existing]);
  return true;
}

function loadConfig(repo) {
  const text = readRel(repo, 'docs/specs/sdd.config.json');
  if (text == null) throw new SddError('docs/specs/sdd.config.json not found: run init or copy the template');
  let cfg;
  try {
    cfg = JSON.parse(text);
  } catch {
    throw new SddError('docs/specs/sdd.config.json is not valid JSON');
  }
  if (!Array.isArray(cfg.test_commands) || !cfg.test_commands.length) throw new SddError('docs/specs/sdd.config.json: set "test_commands" (each with a command that writes JUnit to {junit})');
  return cfg;
}

function readRegistry(repo) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(stateDir(repo), 'mirrored.json'), 'utf8'));
    const map = raw && typeof raw.keys === 'object' ? raw.keys : raw;
    return Object.fromEntries(Object.entries(map || {}).map(([k, v]) => [k, typeof v === 'string' ? v : v?.sha256 ?? v?.sha ?? null]));
  } catch {
    return {};
  }
}

// ---------- mirror blocks ----------

export function mirrorBlocks(repo, gate) {
  const last = approvals(gate).at(-1);
  const blocks = [];
  if (last) {
    for (const name of ['requirements', 'design']) {
      const rel = specRel(gate.feature, `${name}.md`);
      if (!last.files?.[rel]) continue;
      const text = tryGit(repo.top, ['show', `${last.spec_commit}:${rel}`], { raw: true });
      if (text == null) continue;
      const body = mirrorBody(`Path: ${rel} @ ${String(last.spec_commit).slice(0, 12)}\n\n${text}`);
      blocks.push({ key: `sdd/${gate.feature}/${name}`, sha: mirrorSha(body), body });
    }
  }
  if (gate.sdd.status === 'closed' && gate.sdd.archive_report) {
    const body = mirrorBody(gate.sdd.archive_report);
    blocks.push({ key: `sdd/${gate.feature}/archive-report`, sha: mirrorSha(body), body });
  }
  return blocks;
}

function pendingCopies(repo) {
  const registry = readRegistry(repo);
  const pending = [];
  for (const g of listGates(repo.top)) {
    if (g.corrupt) continue;
    for (const b of mirrorBlocks(repo, g)) if (registry[b.key] !== b.sha) pending.push(`${b.key} (${registry[b.key] ? 'changed since the last copy' : 'never copied'})`);
  }
  return pending;
}

function iterationHeader(top) {
  const dir = path.join(top, 'docs', 'iterations');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => /^\d+\.md$/.test(f));
  } catch {
    return null;
  }
  if (!files.length) return null;
  const name = files.sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).at(-1);
  const text = normalizeText(fs.readFileSync(path.join(dir, name), 'utf8'));
  const cut = text.search(/^## /m);
  return { name, header: (cut === -1 ? text : text.slice(0, cut)).trim() };
}

// ---------- init ----------

function scaffold(repo, feature) {
  const written = [];
  const put = (template, rel, vars = {}) => {
    const target = path.join(repo.top, rel);
    if (fs.existsSync(target)) return;
    let text = fs.readFileSync(path.join(TEMPLATES, template), 'utf8');
    for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{{${k}}}`, v);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
    written.push(rel);
  };
  if (feature !== '_project') {
    put('requirements.md', specRel(feature, 'requirements.md'), { feature });
    put('design.md', specRel(feature, 'design.md'), { feature });
  }
  put('sdd.config.json', 'docs/specs/sdd.config.json');
  return written;
}

export function cmdInit(cwd, feature, out) {
  validFeature(feature);
  const repo = needRepo(cwd);
  if (!heartbeatFresh(repo))
    throw new SddError(
      `gates off: no fresh heartbeat from cto-flow-gates in this repository, so init will not open the gate.\nThe user enables the gates in this folder and restarts Claude Code here:\n  ${ENABLE_GATES}`,
    );
  if (!repo.branch) throw new SddError('HEAD is detached: check out a branch first');
  const def = defaultBranch(repo);
  if (repo.branch === def) {
    if (feature !== '_project') throw new SddError(`refusing on the default branch "${def}": create a feature branch first`);
    if (hasSourceCode(repo)) throw new SddError(`refusing _project on the default branch "${def}": the repository already has source code`);
  }
  const file = path.join(repo.top, 'docs', 'specs', feature, 'sdd.json');
  if (fs.existsSync(file)) throw new SddError(`docs/specs/${feature}/sdd.json already exists: the gate was opened before (use status), or pick a new feature name`);
  const other = owningGate(repo);
  if (other) throw new SddError(`branch "${repo.branch}" is already owned by the open gate "${other.feature}"`);
  if (!repo.head && feature !== '_project') throw new SddError('the repository has no commit yet: commit once so base_sha exists');
  const base = repo.head ? (repo.branch !== def && tryGit(repo.top, ['merge-base', 'HEAD', def])) || repo.head : null;
  const enforcement = detectEnforcement(repo.top);
  const sdd = {
    feature,
    status: 'open',
    mode: 'solo',
    branch: repo.branch,
    base_sha: base,
    engram_project: engramProject(repo),
    enforcement,
    checker_version: checkerVersion(),
    created_at: new Date().toISOString(),
    approvals: [],
    waivers: [],
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(sdd, null, 2)}\n`);
  const written = [`docs/specs/${feature}/sdd.json`, ...scaffold(repo, feature)];
  writeBaseline(repo, feature);
  const preexisting = Object.keys(readBaseline(repo, feature).dirty).filter((r) => !isExempt(r)).length;
  out(`Opened SDD gate "${feature}" on branch ${repo.branch}${feature === '_project' ? ' (it owns every branch until A1)' : ''}.`);
  out(`base_sha: ${base ?? 'none (no commit yet)'} | enforcement: ${enforcement} | Engram project: ${sdd.engram_project}`);
  out(`Wrote: ${written.join(', ')}`);
  out(`H2 baseline taken: ${preexisting} uncommitted code file(s) that already existed stay allowed.`);
  if (enforcement === 'advisory') out(ADVISORY_NOTE);
  out('Until the user approves, only docs/, odd/ and spikes/ are writable. The user approves in their own terminal:');
  out(`  ${humanCommand('approve', feature)}`);
  return 0;
}

// ---------- status ----------

export function cmdStatus(cwd, out, now = Date.now()) {
  const repo = repoAt(cwd);
  if (!repo) {
    out('no SDD gate here');
    return 0;
  }
  const gate = owningGate(repo);
  if (!gate) out('no SDD gate here');
  else {
    const st = gateState(repo, gate);
    const scope = gate.corrupt ? 'every branch while sdd.json is unreadable' : gate.feature === '_project' && !approvals(gate).length ? 'every branch until A1' : `branch ${gate.sdd.branch}`;
    out(`SDD gate: ${gate.feature} (${scope})`);
    if (st.state === 'corrupt') out(`State: corrupt. docs/specs/${gate.feature}/sdd.json is not valid JSON; restore it from git. Code writes are blocked.`);
    if (st.state === 'draft') out('State: draft. Code writes wait for the approval; only docs/, odd/ and spikes/ are writable.');
    if (st.state === 'stale') out(`State: stale. Changed since the last approval: ${st.changed.join(', ')}. Code writes wait for a new approval.`);
    if (st.state === 'approved') out(`State: approved (${st.approval.at}).`);
    if (heartbeatFresh(repo, now)) out(`Hooks: on (heartbeat ${Math.round(heartbeatAgeMs(repo, now) / 60000)} min ago).`);
    else out(`gates off: no fresh heartbeat from cto-flow-gates. Stop work on this SDD feature until the user enables the gates and restarts Claude Code here:\n  ${ENABLE_GATES}`);
    if (gate.sdd?.enforcement === 'advisory') out(ADVISORY_NOTE);
    out(st.state === 'approved' ? 'A new spec version is approved by the user in their own terminal (never by Claude):' : 'The user approves in their own terminal (never Claude):');
    out(`  ${humanCommand('approve', gate.feature)}`);
  }
  const it = iterationHeader(repo.top);
  if (it) out(`\nIteration ${it.name}:\n${it.header}`);
  let reports = [];
  try {
    reports = fs.readdirSync(stateDir(repo)).filter((f) => /^report-.+\.txt$/.test(f)).sort();
  } catch {
    /* no local state yet */
  }
  for (const r of reports) out(`\n${r}:\n${fs.readFileSync(path.join(stateDir(repo), r), 'utf8').trimEnd()}`);
  const pending = pendingCopies(repo);
  if (pending.length) out(`\nPending Engram copies (sdd.mjs mirror-text <feature>, mem_save, then flow.mjs mirrored):\n${pending.map((p) => `  ${p}`).join('\n')}`);
  return 0;
}

// ---------- lint ----------

function lintFor(repo, feature) {
  return lintSpec({
    feature,
    requirementsText: readRel(repo, specRel(feature, 'requirements.md')),
    designText: readRel(repo, specRel(feature, 'design.md')),
    ledgerText: readRel(repo, `odd/tasks/${feature}.md`),
  });
}

export function cmdLint(cwd, feature, out) {
  validFeature(feature);
  const repo = needRepo(cwd);
  const lint = lintFor(repo, feature);
  for (const e of lint.errors) out(`ERROR ${e}`);
  for (const w of lint.warnings) out(`WARN  ${w}`);
  for (const f of lint.flags) out(`FLAG  ${f}`);
  if (lint.coverage.length) {
    out('\n| S# | Requirements |\n|---|---|');
    for (const c of lint.coverage) out(`| ${c.s} | ${c.ids.join(', ') || '(none)'} |`);
  }
  out(lint.errors.length ? `\nlint: ${lint.errors.length} error(s)` : '\nlint: ok');
  return lint.errors.length ? 1 : 0;
}

// ---------- approve and waive (logic only; the CLI adds the terminal rules) ----------

function normativeDiff(repo, prev, files) {
  const show = (rev, rel) => tryGit(repo.top, ['show', `${rev}:${rel}`], { raw: true });
  const render = (rev, rels) => rels.map((rel) => `=== ${rel} ===\n${(() => { const t = show(rev, rel); return t == null ? '(missing)\n' : normativeText(rel, t); })()}`).join('\n');
  const current = render('HEAD', files);
  if (!prev) return { first: true, text: current };
  const old = render(prev.spec_commit, Object.keys(prev.files || {}).sort());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-diff-'));
  try {
    fs.writeFileSync(path.join(tmp, 'approved'), old);
    fs.writeFileSync(path.join(tmp, 'proposed'), current);
    const r = spawnSync('git', ['diff', '--no-index', '--no-color', '-U3', '--', 'approved', 'proposed'], { cwd: tmp, encoding: 'utf8', windowsHide: true });
    const text = (r.stdout || '').split('\n').filter((l) => !/^(diff --git|index )/.test(l)).join('\n');
    return { first: false, text: text.trim() ? text : '(no normative change)' };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const oneTimeCode = () => `${Array.from({ length: 3 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')}-${Array.from({ length: 3 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')}`;

// approve and waive run only in the user's own terminal. The cores enforce it themselves, so a
// script that imports them gets the same refusal as the CLI. No flag or env var bypasses it.
export function terminalOnly(sub) {
  if ('CLAUDECODE' in process.env) throw new SddError(`${sub} refuses to run inside Claude Code (CLAUDECODE is set). The user runs it in their own terminal.`);
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new SddError(`${sub} needs an interactive terminal (stdin and stdout). The user runs it in their own terminal.`);
}

// confirm({ feature, diff, first, flags, warnings, code }) resolves to the text the human typed.
export async function approveCore({ cwd, feature, confirm }) {
  terminalOnly('approve');
  validFeature(feature);
  const repo = needRepo(cwd);
  const gate = loadGate(repo, feature);
  if (gate.sdd.status !== 'open') throw new SddError(`gate "${feature}" is ${gate.sdd.status}: nothing to approve`);
  if (repo.branch !== gate.sdd.branch) throw new SddError(`gate "${feature}" belongs to branch "${gate.sdd.branch}": check it out first`);
  const files = specFiles(repo.top, feature);
  if (!files.length) throw new SddError(`no spec files to approve for "${feature}"`);
  let lint = { errors: [], warnings: [], flags: [] };
  if (feature !== '_project' || files.includes(specRel(feature, 'requirements.md'))) lint = lintFor(repo, feature);
  if (lint.errors.length) throw new SddError(`the spec has lint errors; fix them before approving:\n  ${lint.errors.join('\n  ')}`);
  const sddRel = specRel(feature, 'sdd.json');
  commitPaths(repo, [...files, sddRel], `docs(sdd): spec ${feature} for approval`);
  const head = git(repo.top, ['rev-parse', 'HEAD']);
  const hashed = {};
  const drift = [];
  for (const rel of files) {
    const blob = git(repo.top, ['show', `HEAD:${rel}`], { raw: true });
    hashed[rel] = { blob_sha256: sha256(normalizeText(blob)), normative_sha256: normativeHash(rel, blob) };
    if (normativeHash(rel, readRel(repo, rel) ?? '') !== hashed[rel].normative_sha256) drift.push(rel);
  }
  if (drift.length) throw new SddError(`the working copy differs from the committed spec after the commit (a hook rewrote it without staging?): ${drift.join(', ')}`);
  const prev = approvals(gate).at(-1) || null;
  const diff = normativeDiff(repo, prev, files);
  const code = oneTimeCode();
  const typed = await confirm({ feature, diff: diff.text, first: diff.first, flags: lint.flags, warnings: lint.warnings, code });
  if (String(typed ?? '').trim().toUpperCase() !== code) throw new SddError('the code does not match: nothing was approved');
  const fresh = loadGate(repo, feature);
  fresh.sdd.approvals = [
    ...approvals(fresh),
    {
      at: new Date().toISOString(),
      by: identity(repo),
      spec_commit: head,
      base_sha: fresh.sdd.base_sha,
      scope: prev ? 'delta' : 'full',
      files: hashed,
      versions: { checker: checkerVersion(), node: process.version, git: tryGit(repo.top, ['--version']) || '' },
    },
  ];
  saveSdd(fresh);
  commitPaths(repo, [sddRel], `docs(sdd): approve ${feature}`);
  writeBaseline(repoAt(repo.top), feature);
  return { approval: fresh.sdd.approvals.at(-1), flags: lint.flags };
}

// confirm({ feature, row, current, code }) resolves to { reason, typed }.
export async function waiveCore({ cwd, feature, row, confirm }) {
  terminalOnly('waive');
  validFeature(feature);
  const repo = needRepo(cwd);
  const gate = loadGate(repo, feature);
  if (gate.sdd.status !== 'open') throw new SddError(`gate "${feature}" is ${gate.sdd.status}: nothing to waive`);
  const verifyRel = specRel(feature, 'verify.md');
  const verify = readRel(repo, verifyRel);
  if (verify == null) throw new SddError(`${verifyRel} not found: run evidence first`);
  const found = parseVerifyRows(verify).find((r) => r.id === row);
  if (!found) throw new SddError(`row ${row} is not in ${verifyRel}`);
  if (!found.status.startsWith('Unverified')) throw new SddError(`row ${row} is "${found.status}": only Unverified rows can be waived`);
  const code = oneTimeCode();
  const answer = await confirm({ feature, row, current: found.status, code });
  const reason = String(answer?.reason ?? '').trim();
  if (!reason) throw new SddError('a waiver needs a reason: nothing was waived');
  if (String(answer?.typed ?? '').trim().toUpperCase() !== code) throw new SddError('the code does not match: nothing was waived');
  gate.sdd.waivers = [
    ...(gate.sdd.waivers || []),
    { row, reason, at: new Date().toISOString(), by: identity(repo), code_fingerprint: verifyField(verify, 'Code-fingerprint') },
  ];
  saveSdd(gate);
  const cell = `Waived: ${reason.replace(/\|/g, '/')}`;
  const updated = normalizeText(verify)
    .split('\n')
    .map((l) => (l.startsWith(`| ${row} |`) ? l.replace(/\|[^|]*\|\s*$/, `| ${cell} |`) : l))
    .join('\n');
  fs.writeFileSync(path.join(repo.top, verifyRel), updated);
  commitPaths(repo, [specRel(feature, 'sdd.json'), verifyRel], `docs(sdd): waive ${row} in ${feature}`);
  return { row, reason };
}

// ---------- evidence ----------

function fileLineOf(repo) {
  return (id) => {
    const o = tryGit(repo.top, ['grep', '-n', '-F', '-e', `[${id}]`, '--', '.', ':(exclude)docs', ':(exclude)odd', ':(exclude)spikes']);
    const first = o?.split('\n')[0];
    return first ? first.split(':').slice(0, 2).join(':') : '';
  };
}

export function computeEvidence(repo, gate) {
  const config = loadConfig(repo);
  const reqRel = specRel(gate.feature, 'requirements.md');
  const reqText = readRel(repo, reqRel);
  if (reqText == null) throw new SddError(`${reqRel} not found`);
  const spec = parseRequirements(reqText);
  const head = runTests(config, repo.top);
  if (!head.ok) throw new SddError(`the test commands gave no usable JUnit at HEAD:\n  ${head.notes.join('\n  ') || 'no test cases'}`);
  const baseSha = gate.sdd.base_sha ?? null;
  const base = baseSha ? runBase(repo, config, baseSha) : { ok: true, cases: [], notes: [] };
  const needsMutation = spec.risks.some((n) => n >= 1 && n <= 4);
  const mutation = { configured: Boolean(config.mutation_command), threshold: config.mutation_threshold ?? null, score: null, note: '' };
  if (needsMutation && mutation.configured && mutation.threshold != null) Object.assign(mutation, runMutation(repo, config));
  const matrix = buildMatrix({ spec, head, base, baseSha, mutation, needsMutation, waivers: gate.sdd.waivers || [], fileLine: fileLineOf(repo) });
  const probes = runProbes(repo, config);
  return { config, spec, head, base, baseSha, mutation, needsMutation, matrix, probes };
}

function renderVerify(gate, ev, meta) {
  const sha7 = (s) => (s ? String(s).slice(0, 7) : 'none');
  const esc = (s) => String(s).replace(/\|/g, '/');
  const lines = [
    `# Verify: ${gate.feature}`,
    '',
    '<!-- Written by sdd.mjs evidence. /cto-flow:verify fills ## Verdict. Never edit the matrix by hand. -->',
    '',
    `Code-fingerprint: ${meta.fingerprint}`,
    `HEAD: ${meta.head}`,
    `Base-SHA: ${ev.baseSha ?? 'none'}`,
    `Spec-commit: ${meta.specCommit}`,
    `Generated: ${meta.at}`,
    '',
    `| ID | S# | tests | result @${sha7(meta.head)} vs base ${sha7(ev.baseSha)} | file:line | Status |`,
    '|---|---|---|---|---|---|',
    ...ev.matrix.rows.map((r) => `| ${r.id} | ${esc(r.sources.join(', ') || '-')} | ${esc(r.tests.join('; ') || '-')} | ${esc(r.result)} | ${esc(r.fileLine || '-')} | ${esc(rowCell(r))} |`),
    '',
    '## Removed-ID tests',
    ...(ev.matrix.removedTests.length ? ev.matrix.removedTests.map((t) => `- ${t}`) : ['- none']),
    '',
    '## Orphan tags',
    ...(ev.matrix.orphans.length ? ev.matrix.orphans.map((t) => `- ${t}`) : ['- none']),
    '',
    '## Probes',
    ...(ev.probes.length ? ev.probes.map((p) => `- ${p.id || '-'} \`${p.command}\`: ${p.ok ? 'ok' : 'FAILED'} (exit ${p.exit})`) : ['- none configured']),
    '',
    '## Base run',
    ...(ev.base.notes.length ? ev.base.notes.map((n) => `- ${n}`) : [`- ${ev.baseSha ? `${ev.base.cases.length} test case(s) at base` : 'no base commit'}`]),
    '',
    '## Verdict',
    'Verdict: pending',
    `Evidence: ${meta.fingerprint}`,
    `Runs: ${meta.runs}`,
    '',
  ];
  return lines.join('\n');
}

export function cmdEvidence(cwd, feature, out) {
  validFeature(feature);
  const repo = needRepo(cwd);
  const gate = loadGate(repo, feature);
  if (gate.sdd.status !== 'open') throw new SddError(`gate "${feature}" is ${gate.sdd.status}`);
  const st = gateState(repo, gate);
  if (st.state !== 'approved') throw new SddError(`the spec is ${st.state}: evidence needs the approved spec${st.changed.length ? ` (changed: ${st.changed.join(', ')})` : ''}`);
  const dirty = dirtyCode(repo);
  if (dirty.length) throw new SddError(`commit the code first; evidence speaks for a commit. Uncommitted: ${dirty.slice(0, 10).join(', ')}`);
  const ev = computeEvidence(repo, gate);
  const verifyRel = specRel(feature, 'verify.md');
  const previous = readRel(repo, verifyRel);
  const runs = Number(verifyField(previous ?? '', 'Runs') ?? 0) || 0;
  const meta = { fingerprint: codeFingerprint(repo), head: repo.head, specCommit: st.approval.spec_commit, at: new Date().toISOString(), runs };
  fs.writeFileSync(path.join(repo.top, verifyRel), renderVerify(gate, ev, meta));
  const lint = lintFor(repo, feature);
  const diff = tryGit(repo.top, ['diff', '--no-color', ev.baseSha || '4b825dc642cb6eb9a060e54bf8d69288fbee4904', 'HEAD', '--', '.', ':(exclude)docs', ':(exclude)odd', ':(exclude)spikes'], { raw: true }) || '';
  const input = {
    feature,
    capability: ev.spec.capability,
    risk_items: ev.spec.risks,
    enforcement: gate.sdd.enforcement,
    base_sha: ev.baseSha,
    head_sha: repo.head,
    code_fingerprint: meta.fingerprint,
    spec_commit: meta.specCommit,
    approved_hashes: st.approval.files,
    requirements: ev.spec.reqs.map((r) => ({ id: r.id, delta: r.delta, kind: r.kind, text: r.text, sources: r.proposed ? ['proposed'] : r.sources, previously: r.fields.previously, reason: r.fields.reason, migration: r.fields.migration })),
    s_numbers: Object.fromEntries(parseLedgerSpecs(readRel(repo, `odd/tasks/${feature}.md`)) ?? []),
    design_risk_sections: normativeText(specRel(feature, 'design.md'), readRel(repo, specRel(feature, 'design.md')) ?? ''),
    matrix: ev.matrix.rows,
    removed_id_tests: ev.matrix.removedTests,
    orphan_tests: ev.matrix.orphans,
    probes: ev.probes,
    mutation: ev.needsMutation ? ev.mutation : 'not required (no risk item 1-4)',
    base_run_notes: ev.base.notes,
    waivers: gate.sdd.waivers || [],
    lint_flags: lint.flags,
    diff: diff.length > DIFF_LIMIT ? diff.slice(0, DIFF_LIMIT) : diff,
    diff_truncated: diff.length > DIFF_LIMIT,
    verifier_runs_so_far: runs,
  };
  const inputFile = path.join(stateDir(repo), feature, 'input.json');
  fs.mkdirSync(path.dirname(inputFile), { recursive: true });
  fs.writeFileSync(inputFile, `${JSON.stringify(input, null, 2)}\n`);
  for (const r of ev.matrix.rows) out(`${r.id}: ${rowCell(r)}`);
  if (ev.matrix.removedTests.length) out(`Removed-ID tests (verification fails): ${ev.matrix.removedTests.join('; ')}`);
  if (ev.matrix.orphans.length) out(`Orphan tags: ${ev.matrix.orphans.join('; ')}`);
  out(`Wrote ${verifyRel}`);
  out(`Verifier input: ${inputFile}`);
  out(`Verifier runs so far: ${runs} of ${MAX_VERIFIER_RUNS}`);
  out(rowsPass(ev.matrix) ? 'evidence: all rows Met or Waived' : 'evidence: open rows remain');
  return 0;
}

// ---------- close ----------

function closeBlockers(repo, gate) {
  const blockers = [];
  const st = gateState(repo, gate);
  if (st.state !== 'approved') return [`the spec is ${st.state}`];
  for (const [rel, h] of Object.entries(st.approval.files)) {
    const blob = tryGit(repo.top, ['show', `HEAD:${rel}`], { raw: true });
    if (blob == null || normativeHash(rel, blob) !== h.normative_sha256) blockers.push(`${rel} at HEAD is not the approved text`);
  }
  const dirty = dirtyCode(repo);
  if (dirty.length) blockers.push(`uncommitted code: ${dirty.slice(0, 10).join(', ')}`);
  const needsRows = Boolean(st.approval.files[specRel(gate.feature, 'requirements.md')]);
  if (!needsRows) return blockers;
  const verify = readRel(repo, specRel(gate.feature, 'verify.md'));
  if (verify == null) return [...blockers, 'verify.md not found: run evidence and /cto-flow:verify'];
  const fp = codeFingerprint(repo);
  if (verifyField(verify, 'Code-fingerprint') !== fp) blockers.push('the evidence is for another code state: run evidence again');
  if (verifyField(verify, 'Verdict') !== 'PASS' || verifyField(verify, 'Evidence') !== fp) blockers.push('no PASS verdict for this evidence: run /cto-flow:verify');
  const open = parseVerifyRows(verify).filter((r) => !/^(Met|Waived)\b/.test(r.status));
  if (open.length) blockers.push(`open rows: ${open.map((r) => `${r.id} ${r.status}`).join('; ')}`);
  const removed = /## Removed-ID tests\n([\s\S]*?)(\n## |$)/.exec(normalizeText(verify));
  if (removed && !/^- none\s*$/m.test(removed[1])) blockers.push('tests still tag REMOVED requirements');
  return blockers;
}

function archiveReport(repo, gate, spec, capRel, date) {
  const base = gate.sdd.base_sha;
  const log = base ? tryGit(repo.top, ['log', '--oneline', '--no-decorate', '-n', '30', `${base}..HEAD`]) : tryGit(repo.top, ['log', '--oneline', '--no-decorate', '-n', '30']);
  const verify = readRel(repo, specRel(gate.feature, 'verify.md')) ?? '';
  const rows = parseVerifyRows(verify);
  const last = approvals(gate).at(-1);
  return [
    `Archive report: ${gate.feature}`,
    `Closed: ${date} on branch ${gate.sdd.branch}`,
    `Capability: ${spec?.capability ?? '-'}${capRel ? ` (${capRel})` : ''}`,
    `Approvals: ${approvals(gate).length}, last ${last?.at?.slice(0, 10) ?? '-'}`,
    `Rows: ${rows.map((r) => `${r.id} ${r.status}`).join('; ') || '-'}`,
    `Verdict: ${verifyField(verify, 'Verdict') ?? '-'} after ${verifyField(verify, 'Runs') ?? '0'} verifier run(s)`,
    `Checks: approval current, evidence matches HEAD, rows closed (sdd.mjs close, checker ${checkerVersion()})`,
    `Enforcement: ${gate.sdd.enforcement}`,
    `Docs: docs/specs/${gate.feature}/requirements.md, design.md, verify.md`,
    'Commits:',
    ...(log ? log.split('\n').map((l) => `  ${l}`) : ['  -']),
    'Pending: merge to the default branch is the user\'s decision.',
  ].join('\n');
}

export function cmdClose(cwd, feature, out) {
  validFeature(feature);
  const repo = needRepo(cwd);
  const gate = loadGate(repo, feature);
  if (gate.sdd.status !== 'open') throw new SddError(`gate "${feature}" is already ${gate.sdd.status}`);
  const blockers = closeBlockers(repo, gate);
  if (blockers.length) throw new SddError(`close refused:\n  ${blockers.join('\n  ')}`);
  const date = new Date().toISOString().slice(0, 10);
  const reqText = tryGit(repo.top, ['show', `HEAD:${specRel(feature, 'requirements.md')}`], { raw: true });
  const spec = reqText == null ? null : parseRequirements(reqText);
  let capRel = null;
  if (spec?.reqs.length) {
    capRel = `docs/specs/capabilities/${spec.capability.toLowerCase()}.md`;
    const capText = readRel(repo, capRel);
    const errors = deltaErrors(capText, spec, feature);
    if (errors.length) throw new SddError(`close refused:\n  ${errors.join('\n  ')}`);
    fs.mkdirSync(path.join(repo.top, 'docs', 'specs', 'capabilities'), { recursive: true });
    fs.writeFileSync(path.join(repo.top, capRel), mergeCapability(capText, spec, feature, date));
  }
  const report = archiveReport(repo, gate, spec, capRel, date);
  Object.assign(gate.sdd, { status: 'closed', closed_at: new Date().toISOString(), closed_head: repo.head, archive_report: report });
  saveSdd(gate);
  const body = mirrorBody(report);
  out(`Closed SDD gate "${feature}".${capRel ? ` Living spec: ${capRel}` : ''}`);
  out('Commit docs/specs/ now. Then save the archive report below in Engram (mem_save, type architecture, capture_prompt false) and run flow.mjs mirrored with its key and sha256.');
  out(formatBlock({ key: `sdd/${feature}/archive-report`, sha: mirrorSha(body), body }).trimEnd());
  return 0;
}

// ---------- check (alias ci): the full local re-check ----------

export function cmdCheck(cwd, feature, out) {
  validFeature(feature);
  const repo = needRepo(cwd);
  const gate = loadGate(repo, feature);
  const results = [];
  const add = (name, ok, detail = '') => results.push({ name, ok, detail });
  const last = approvals(gate).at(-1);
  const lint = lintFor(repo, feature);
  add('lint', !lint.errors.length, lint.errors.join('; '));
  if (!last) add('hashes', false, 'no approval recorded');
  else {
    const bad = Object.entries(last.files).filter(([rel, h]) => {
      const blob = tryGit(repo.top, ['show', `HEAD:${rel}`], { raw: true });
      return blob == null || normativeHash(rel, blob) !== h.normative_sha256;
    });
    const current = specFiles(repo.top, feature).filter((rel) => !(rel in last.files));
    add('hashes', !bad.length && !current.length, [...bad.map(([rel]) => `${rel} differs from the approved text`), ...current.map((rel) => `${rel} is not in the approval`)].join('; '));
  }
  add('approvals', Boolean(last && last.by && last.spec_commit), last ? '' : 'missing');
  const spec = lint.spec;
  if (spec) {
    const capRel = `docs/specs/capabilities/${(spec.capability || '').toLowerCase()}.md`;
    const capText = readRel(repo, capRel);
    const reuse = deltaErrors(capText, spec, feature).filter((e) => e.includes('reused'));
    add('id reuse', !reuse.length, reuse.join('; '));
    let ev = null;
    try {
      ev = computeEvidence(repo, gate);
      const open = ev.matrix.rows.filter((r) => r.status !== 'Met' && r.status !== 'Waived');
      add('matrix', rowsPass(ev.matrix), [...open.map((r) => `${r.id} ${rowCell(r)}`), ...ev.matrix.removedTests.map((t) => `removed-ID test: ${t}`)].join('; '));
    } catch (e) {
      add('matrix', false, e.message.split('\n')[0]);
    }
    const verify = readRel(repo, specRel(feature, 'verify.md')) ?? '';
    const fp = codeFingerprint(repo);
    add('verdict', verifyField(verify, 'Verdict') === 'PASS' && verifyField(verify, 'Evidence') === fp, 'needs Verdict: PASS for the current code fingerprint');
    add('living spec', gate.sdd.status === 'closed' && isMerged(capText, spec, feature), gate.sdd.status === 'closed' ? `${capRel} lacks the deltas` : 'not closed: run close');
    let config = {};
    try {
      config = JSON.parse(readRel(repo, 'docs/specs/sdd.config.json') ?? '{}');
    } catch {
      /* reported by the matrix */
    }
    const changed = gate.sdd.base_sha ? (tryGit(repo.top, ['diff', '--name-only', gate.sdd.base_sha, 'HEAD']) || '').split('\n').filter(Boolean) : [];
    const undeclared = undeclaredRiskPaths(changed, config.risk_paths, spec.risks);
    add('risk paths', !undeclared.length, undeclared.join('; '));
    const added = gate.sdd.base_sha ? (tryGit(repo.top, ['diff', '--name-only', '--diff-filter=A', gate.sdd.base_sha, 'HEAD']) || '').split('\n').filter(Boolean) : [];
    const leaks = added.filter((f) => f.startsWith('spikes/') || f === 'feature_list.json');
    add('default-branch hygiene', !leaks.length, leaks.map((f) => `${f} must not reach the default branch`).join('; '));
  }
  const threats = readRel(repo, 'docs/security/threat-model.md');
  const openThreats = threats ? normalizeText(threats).split('\n').filter((l) => /^\|\s*TH-\d+/.test(l) && /\|\s*Open\s*\|\s*$/i.test(l)).length : 0;
  add('threats', openThreats === 0, openThreats ? `${openThreats} threat(s) Open in docs/security/threat-model.md` : '');
  for (const r of results) out(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}${!r.ok && r.detail ? `: ${r.detail}` : ''}`);
  if (gate.sdd.enforcement !== 'ci') out(ADVISORY_NOTE);
  const failed = results.filter((r) => !r.ok).length;
  out(failed ? `sdd-check: ${failed} check(s) failed` : 'sdd-check: all checks passed');
  return failed ? 1 : 0;
}

// ---------- canary (read-only) ----------

export function cmdCanary(file, out) {
  const target = file || path.join(os.homedir(), '.claude', 'CLAUDE.md');
  let text;
  try {
    text = fs.readFileSync(target, 'utf8');
  } catch {
    throw new SddError(`cannot read ${target}`);
  }
  const checks = [...ODD_ANCHORS.map((p) => ['ODD anchor', p]), ['routing block', ROUTING_MARKER]];
  let missing = 0;
  for (const [kind, phrase] of checks) {
    const ok = text.includes(phrase);
    if (!ok) missing++;
    out(`${ok ? 'OK     ' : 'MISSING'} ${kind}: ${phrase}`);
  }
  out(missing ? `canary: ${missing} missing in ${target}` : `canary: ok (${target})`);
  return missing ? 1 : 0;
}

// ---------- mirror-text ----------

export function cmdMirrorText(cwd, feature, out, err) {
  validFeature(feature);
  const repo = needRepo(cwd);
  const blocks = mirrorBlocks(repo, loadGate(repo, feature));
  if (!blocks.length) err(`nothing approved to mirror for "${feature}" yet`);
  if (blocks.length) out(blocks.map(formatBlock).join('').trimEnd());
  return 0;
}
