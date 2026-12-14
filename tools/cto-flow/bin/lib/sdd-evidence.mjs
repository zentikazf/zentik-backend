// Evidence matrix: JUnit results at HEAD and at base_sha, fail-at-base rule, preserve rows,
// mutation for risk items 1-4, spec probes against isolated state.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { git, isExempt, tryGit } from './sdd-core.mjs';
import { TAG_RE } from './sdd-spec.mjs';

const TEST_FILE = /(^|\/)(test|tests|__tests__|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$/;

// ---------- JUnit ----------

function decode(s) {
  let out = s;
  for (let i = 0; i < 2; i++) {
    const next = out
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&amp;/g, '&');
    if (next === out) break;
    out = next;
  }
  return out;
}

function attrs(tag) {
  const a = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) a[m[1]] = decode(m[2]);
  return a;
}

// [{ name, classname, file, status: 'pass' | 'fail' | 'skip' }]
export function parseJUnit(xml) {
  const cases = [];
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const m of xml.matchAll(re)) {
    const a = attrs(m[1]);
    const inner = m[3] || '';
    const status = /<(failure|error)\b/.test(inner) ? 'fail' : /<skipped\b/.test(inner) ? 'skip' : 'pass';
    cases.push({ name: a.name || '', classname: a.classname || '', file: a.file || '', status });
  }
  return cases;
}

export const tagsOf = (testcase) => [...`${testcase.name} ${testcase.classname}`.matchAll(TAG_RE)].map((m) => m[1]);

// ---------- running commands ----------

function childEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT; // a nested `node --test` would otherwise report to our own runner
  return env;
}

export function runShell(command, cwd, env = {}) {
  const r = spawnSync(command, { cwd, shell: true, encoding: 'utf8', env: childEnv(env), maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || (r.error ? String(r.error) : '') };
}

const tail = (s, n = 1500) => (s.length > n ? `...${s.slice(-n)}` : s);

// Runs every configured test command in `root`; returns { ok, cases, notes }.
export function runTests(config, root) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-junit-'));
  const cases = [];
  const notes = [];
  try {
    for (const [i, t] of (config.test_commands || []).entries()) {
      const junit = path.join(tmp, `junit-${i}.xml`);
      const command = String(t.command).replaceAll('{junit}', `"${junit}"`);
      const file = t.junit ? path.resolve(root, t.junit) : junit;
      fs.rmSync(file, { force: true }); // never read a report left by an earlier run
      const r = runShell(command, root);
      if (!fs.existsSync(file)) {
        notes.push(`${t.name || `command ${i + 1}`}: no JUnit at ${file} (exit ${r.status}) ${tail(r.stderr || r.stdout, 400)}`.trim());
        continue;
      }
      for (const c of parseJUnit(fs.readFileSync(file, 'utf8'))) {
        // jest-junit writes `file` relative to the run root: resolve it there, not against this process's cwd
        // (the base run happens in a temporary worktree while this process stays in the repo).
        const rel = c.file ? path.relative(root, path.resolve(root, c.file)).split(path.sep).join('/') : c.classname;
        cases.push({ ...c, key: `${rel}::${c.name}`, rel });
      }
      if (t.junit) fs.rmSync(file, { force: true });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return { ok: cases.length > 0 && notes.length === 0, cases, notes };
}

// ---------- base run in a temporary worktree outside the workspace ----------

// Runs the tests at base_sha with HEAD's test files copied in. The worktree is removed afterwards;
// a linked node_modules is unlinked first so removal never follows it into the real folder.
export function runBase(repo, config, baseSha) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-base-')));
  const notes = [];
  let link = null;
  try {
    git(repo.top, ['worktree', 'add', '--detach', '--force', dir, baseSha]);
    const changed = git(repo.top, ['diff', '--name-only', '-z', '--diff-filter=AMR', baseSha, 'HEAD'], { raw: true }).split('\0').filter(Boolean);
    const tagged = new Set((tryGit(repo.top, ['grep', '-l', '-z', '-E', '\\[[A-Z][A-Z0-9]*-R[0-9]+\\]', 'HEAD', '--', '.'], { raw: true }) || '').split('\0').filter(Boolean).map((p) => p.replace(/^HEAD:/, '')));
    for (const rel of changed) {
      if (isExempt(rel) || !(TEST_FILE.test(rel) || tagged.has(rel))) continue;
      const target = path.join(dir, rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, git(repo.top, ['show', `HEAD:${rel}`], { raw: true }));
    }
    const modules = path.join(repo.top, 'node_modules');
    if (fs.existsSync(modules) && !fs.existsSync(path.join(dir, 'node_modules'))) {
      link = path.join(dir, 'node_modules');
      fs.symlinkSync(modules, link, process.platform === 'win32' ? 'junction' : 'dir');
    }
    if (config.base_setup_command) {
      const r = runShell(config.base_setup_command, dir);
      if (r.status !== 0) notes.push(`base_setup_command failed (exit ${r.status}): ${tail(r.stderr || r.stdout, 400)}`);
    }
    const res = runTests(config, dir);
    return { ...res, notes: [...notes, ...res.notes], dir };
  } catch (e) {
    return { ok: false, cases: [], notes: [...notes, `base run failed: ${e.message.split('\n')[0]}`], dir };
  } finally {
    let safe = true;
    if (link) {
      try {
        fs.unlinkSync(link);
      } catch {
        safe = !fs.existsSync(link);
      }
    }
    if (safe) {
      tryGit(repo.top, ['worktree', 'remove', '--force', dir]);
      fs.rmSync(dir, { recursive: true, force: true });
      tryGit(repo.top, ['worktree', 'prune']);
    }
  }
}

// ---------- mutation ----------

// Score from a report: { score } / { mutationScore } or a Stryker mutation-testing-report.
export function mutationScore(json) {
  if (typeof json?.score === 'number') return json.score;
  if (typeof json?.mutationScore === 'number') return json.mutationScore;
  let detected = 0;
  let total = 0;
  for (const f of Object.values(json?.files || {}))
    for (const m of f.mutants || []) {
      if (['Killed', 'Timeout'].includes(m.status)) detected++;
      if (['Killed', 'Timeout', 'Survived', 'NoCoverage'].includes(m.status)) total++;
    }
  return total ? (detected * 100) / total : null;
}

export function runMutation(repo, config) {
  const r = runShell(config.mutation_command, repo.top);
  const report = config.mutation_report ? path.resolve(repo.top, config.mutation_report) : null;
  let score = null;
  try {
    score = report ? mutationScore(JSON.parse(fs.readFileSync(report, 'utf8'))) : null;
  } catch {
    score = null;
  }
  if (report) fs.rmSync(report, { force: true }); // our artifact: leave the tree as the evidence found it
  return { exit: r.status, score, note: score === null ? `no score (exit ${r.status}) ${tail(r.stderr || r.stdout, 300)}`.trim() : '' };
}

// ---------- probes ----------

export function runProbes(repo, config) {
  return (config.probes || []).map((p) => {
    const state = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-probe-'));
    try {
      const r = runShell(p.command, repo.top, { SDD_PROBE_DIR: state });
      const exitOk = p.expect_exit === undefined || r.status === p.expect_exit;
      const outOk = p.expect_stdout === undefined || r.stdout.includes(p.expect_stdout);
      return { id: p.id || null, command: p.command, exit: r.status, ok: exitOk && outOk, stdout: tail(r.stdout, 800), stderr: tail(r.stderr, 400) };
    } finally {
      fs.rmSync(state, { recursive: true, force: true });
    }
  });
}

// ---------- matrix ----------

// One row per ADDED/MODIFIED requirement: Met, Not Met, Unverified or Waived.
export function buildMatrix({ spec, head, base, baseSha, mutation, needsMutation, waivers = [], fileLine = () => '' }) {
  const removed = new Set(spec.reqs.filter((r) => r.delta === 'REMOVED').map((r) => r.id));
  const known = new Set(spec.reqs.map((r) => r.id));
  const baseByKey = new Map(base.cases.map((c) => [c.key, c]));
  const rows = [];
  for (const r of spec.reqs.filter((x) => x.delta !== 'REMOVED')) {
    const tagged = head.cases.filter((c) => tagsOf(c).includes(r.id));
    const passing = tagged.filter((c) => c.status === 'pass');
    const row = { id: r.id, sources: r.proposed ? ['proposed'] : r.sources, kind: r.kind, tests: tagged.map((c) => c.name), status: 'Met', note: '', fileLine: fileLine(r.id) };
    const atBase = (c) => baseByKey.get(c.key)?.status === 'pass';
    const baseCell = baseSha === null ? 'empty base' : base.ok ? `base ${passing.filter(atBase).length}/${passing.length} pass` : 'base n/a';
    row.result = tagged.length ? `HEAD ${passing.length}/${tagged.length} pass; ${baseCell}` : '-';
    if (r.kind === 'non-behavioral') {
      row.status = 'Unverified';
      row.note = 'non-behavioral, needs waive';
    } else if (!tagged.length) {
      row.status = 'Not Met';
      row.note = `no test tagged [${r.id}]`;
    } else if (!passing.length) {
      row.status = 'Not Met';
      row.note = tagged.every((c) => c.status === 'skip') ? 'tagged tests are skipped' : 'tagged tests fail at HEAD';
    } else if (r.kind === 'preserve') {
      if (baseSha === null) [row.status, row.note] = ['Not Met', 'preserve needs a base commit'];
      else if (!base.ok) [row.status, row.note] = ['Unverified', `base run unavailable: ${base.notes.join('; ')}`];
      else if (!passing.some(atBase)) [row.status, row.note] = ['Not Met', 'preserve test does not pass at base_sha'];
    } else {
      if (baseSha !== null && !base.ok) [row.status, row.note] = ['Unverified', `base run unavailable: ${base.notes.join('; ')}`];
      else if (baseSha !== null && passing.every(atBase)) [row.status, row.note] = ['Not Met', 'tagged tests already pass at base_sha, so they do not prove the change'];
    }
    if (row.status === 'Met' && needsMutation && r.kind === 'behavioral') {
      if (!mutation.configured) [row.status, row.note] = ['Unverified', 'mutation not configured'];
      else if (mutation.threshold == null) [row.status, row.note] = ['Unverified', 'mutation threshold not set'];
      else if (mutation.score == null) [row.status, row.note] = ['Unverified', `mutation run failed: ${mutation.note}`];
      else if (mutation.score < mutation.threshold) [row.status, row.note] = ['Not Met', `mutation score ${mutation.score.toFixed(1)} < ${mutation.threshold}`];
    }
    const waiver = waivers.findLast((w) => w.row === r.id);
    if (row.status === 'Unverified' && waiver) [row.status, row.note] = ['Waived', waiver.reason];
    rows.push(row);
  }
  const removedTests = head.cases.filter((c) => tagsOf(c).some((t) => removed.has(t))).map((c) => c.name);
  const orphans = head.cases.filter((c) => tagsOf(c).some((t) => !known.has(t))).map((c) => c.name);
  return { rows, removedTests, orphans };
}

export const rowCell = (row) => (row.note ? `${row.status}: ${row.note}` : row.status);
export const rowsPass = (m) => m.rows.every((r) => r.status === 'Met' || r.status === 'Waived') && m.removedTests.length === 0;

// Rows back from a verify.md table: [{ id, status }].
export function parseVerifyRows(text) {
  const rows = [];
  // Only the matrix: the verifier report under ## Verdict has its own rows table.
  const matrix = String(text).split(/^## Verdict[ \t]*\r?$/m)[0];
  for (const line of matrix.split(/\r?\n/)) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length < 4 || !/^[A-Z][A-Z0-9]*-R\d+$/.test(cells[1])) continue;
    rows.push({ id: cells[1], status: cells[cells.length - 2] });
  }
  return rows;
}

export function verifyField(text, key) {
  const m = new RegExp(`^${key}:\\s*(.*)$`, 'm').exec(String(text));
  return m ? m[1].trim() : null;
}
