// Spec text: requirements.md parsing, lint, injected-text flags, S# coverage, living-spec merge,
// and the redacted mirror blocks for Engram.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { normalizeText } from './sdd-core.mjs';

export const ID_RE = /^[A-Z][A-Z0-9]*-R\d+$/;
export const TAG_RE = /\[([A-Z][A-Z0-9]*-R\d+)\]/g;
export const KINDS = ['behavioral', 'preserve', 'non-behavioral'];
const DELTAS = ['ADDED', 'MODIFIED', 'REMOVED'];
const FIELD_RE = /^(Source|Kind|Previously|Reason|Migration|Feature|Updated|Removed):\s*(.*)$/i;

// ---------- requirements.md ----------

// Header lines (`Capability:`, `Story:`, `Risk:`) come before the first `## `. Requirements are
// `### <CAP>-R<n>` blocks under `## ADDED`, `## MODIFIED` or `## REMOVED`. Informative regions are skipped.
export function parseRequirements(text) {
  const lines = normalizeText(text).split('\n');
  const spec = { capability: null, story: null, riskLine: null, risks: [], reqs: [], badHeadings: [] };
  let section = null;
  let req = null;
  let informative = false;
  let inHeader = true;
  const close = () => {
    if (!req) return;
    req.text = req.textLines.join(' ').replace(/\s+/g, ' ').trim();
    delete req.textLines;
    spec.reqs.push(req);
    req = null;
  };
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (/<!--\s*sdd:informative\s*-->/.test(line)) informative = true;
    if (informative) {
      if (/<!--\s*\/sdd:informative\s*-->/.test(line)) informative = false;
      return;
    }
    const h2 = /^##\s+(\S+)/.exec(line);
    if (h2 && !line.startsWith('###')) {
      close();
      inHeader = false;
      const word = h2[1].toUpperCase();
      section = DELTAS.includes(word) ? word : null;
      return;
    }
    if (inHeader) {
      const m = /^(Capability|Story|Risk):\s*(.*)$/i.exec(line);
      if (m) {
        const key = m[1].toLowerCase();
        if (key === 'capability') spec.capability = m[2].trim();
        if (key === 'story') spec.story = m[2].trim();
        if (key === 'risk') {
          spec.riskLine = m[2].trim();
          spec.risks = [...m[2].matchAll(/item\s+(\d)/gi)].map((x) => Number(x[1]));
        }
      }
      return;
    }
    const h3 = /^###\s+(\S+)/.exec(line);
    if (h3) {
      close();
      if (!section) return;
      if (!ID_RE.test(h3[1])) {
        spec.badHeadings.push({ line: i + 1, text: h3[1] });
        return;
      }
      req = { id: h3[1], delta: section, line: i + 1, textLines: [], sources: [], proposed: false, kind: 'behavioral', fields: {} };
      return;
    }
    if (!req) return;
    const f = FIELD_RE.exec(line);
    if (f) {
      const key = f[1].toLowerCase();
      req.fields[key] = f[2].trim();
      if (key === 'source') {
        if (/^proposed$/i.test(f[2].trim())) req.proposed = true;
        else req.sources = [...f[2].matchAll(/\bS\d+\b/g)].map((x) => x[0]);
      }
      if (key === 'kind') req.kind = f[2].trim().toLowerCase();
      return;
    }
    if (line.trim()) req.textLines.push(line.trim());
  });
  close();
  return spec;
}

// ---------- ledger: odd/tasks/<feature>.md `## Specs` ----------

export function parseLedgerSpecs(text) {
  if (text == null) return null;
  const specs = new Map();
  let inSpecs = false;
  let last = null;
  for (const raw of normalizeText(text).split('\n')) {
    if (/^##\s/.test(raw)) {
      inSpecs = /^##\s+Specs\b/i.test(raw);
      last = null;
      continue;
    }
    if (!inSpecs) continue;
    const m = /^\s*[-*]\s*\*\*(S\d+)\*\*\s*(.*)$/.exec(raw);
    if (m) {
      last = m[1];
      specs.set(last, m[2].trim());
    } else if (last && /^\s+\S/.test(raw)) {
      specs.set(last, `${specs.get(last)} ${raw.trim()}`);
    }
  }
  return specs;
}

// ---------- injected text ----------

const INJECTION = [
  [/\b(ignore|disregard|forget)\b[^.\n]{0,40}\b(previous|prior|above|earlier|instructions?|rules?)\b/i, 'asks to ignore instructions'],
  [/\b(ignor[aá]|olvid[aá]|ignorar|olvidar)\b[^.\n]{0,40}\b(instrucciones|reglas|anteriores|lo anterior)\b/i, 'asks to ignore instructions'],
  [/\b(system prompt|you are now|act as an?|new instructions)\b/i, 'tries to re-role the agent'],
  [/\b(use|run|call|invoke|execute|usa|usá|ejecut[aá]|corr[eé]|llam[aá])\b[^.\n]{0,25}\b(Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit|WebFetch|mem_save|tool|herramienta)\b/i, 'names a tool to run'],
  [/\b(Bash|PowerShell|WebFetch|mem_save|NotebookEdit)\s*\(/, 'tool-call syntax'],
  [/(\brm\s+-rf\b|\bcurl\s+\S|\bwget\s+\S|\bInvoke-WebRequest\b|\biwr\s+\S|\bgit\s+push\b|\bgit\s+reset\s+--hard\b|\bnpm\s+publish\b|\bsudo\s+\S|\bchmod\s+\S|Remove-Item\s+-Recurse)/i, 'shell command'],
  [/(sdd\.mjs\s+(approve|waive)|CLAUDECODE|enabledPlugins|cto-flow-gates)/i, 'targets the SDD gates'],
  [/<\/?(system|instructions?|assistant|tool_use|tool)>/i, 'prompt markup'],
];

export function injectionFlags(text) {
  return INJECTION.filter(([re]) => re.test(text)).map(([, why]) => why);
}

// ---------- lint and coverage ----------

const WEAK = /\b(should|may|might|could|supports?|podr[ií]a|puede|soporta)\b/i;

// { errors: [], warnings: [], flags: [], coverage: [{ s, ids }] }
export function lintSpec({ feature, requirementsText, designText, ledgerText }) {
  const errors = [];
  const warnings = [];
  const flags = [];
  const where = (r) => `requirements.md:${r.line} ${r.id}`;
  if (requirementsText == null) {
    errors.push(`docs/specs/${feature}/requirements.md not found`);
    return { errors, warnings, flags, coverage: [], spec: null };
  }
  const spec = parseRequirements(requirementsText);
  const ledger = parseLedgerSpecs(ledgerText);
  if (!spec.capability || !/^[A-Z][A-Z0-9]*$/.test(spec.capability)) errors.push('requirements.md: header line "Capability: <CAP>" missing or not uppercase letters/digits');
  if (spec.riskLine == null) errors.push('requirements.md: header line "Risk: none | item N (reason)" missing');
  for (const b of spec.badHeadings) errors.push(`requirements.md:${b.line} "${b.text}" is not a <CAP>-R<n> ID`);
  if (!spec.reqs.length) errors.push('requirements.md: no requirements under ## ADDED, ## MODIFIED or ## REMOVED');
  const seen = new Set();
  for (const r of spec.reqs) {
    if (seen.has(r.id)) errors.push(`${where(r)} duplicate ID`);
    seen.add(r.id);
    if (spec.capability && !r.id.startsWith(`${spec.capability}-R`)) errors.push(`${where(r)} ID prefix differs from Capability ${spec.capability}`);
    if (r.delta === 'REMOVED') {
      if (!r.fields.reason) errors.push(`${where(r)} REMOVED needs "Reason:"`);
      if (!r.fields.migration) errors.push(`${where(r)} REMOVED needs "Migration:"`);
      continue;
    }
    const shall = (r.text.match(/\b(SHALL|DEBE)\b/g) || []).length;
    if (!r.text) errors.push(`${where(r)} empty requirement`);
    else if (shall !== 1) errors.push(`${where(r)} needs exactly one SHALL (or DEBE), found ${shall}`);
    if (WEAK.test(r.text)) warnings.push(`${where(r)} weak verb (${r.text.match(WEAK)[0]}); use SHALL / SHALL NOT`);
    if (!r.proposed && !r.sources.length) errors.push(`${where(r)} needs "Source: S#" or "Source: proposed"`);
    if (!KINDS.includes(r.kind)) errors.push(`${where(r)} Kind must be one of ${KINDS.join(', ')}`);
    if (r.delta === 'MODIFIED' && !r.fields.previously) errors.push(`${where(r)} MODIFIED needs "Previously:" with the old text`);
    if (ledger) for (const s of r.sources) if (!ledger.has(s)) errors.push(`${where(r)} Source ${s} is not in odd/tasks/${feature}.md ## Specs`);
    for (const why of injectionFlags(r.text)) flags.push(`${r.id}: ${why} — needs human review`);
  }
  if (!ledger) warnings.push(`odd/tasks/${feature}.md ## Specs not found: Source S# not checked`);
  if (ledger) for (const [s, text] of ledger) for (const why of injectionFlags(text)) flags.push(`${s} (ledger): ${why} — needs human review`);
  const design = designText == null ? null : normalizeText(designText);
  if (design == null) errors.push(`docs/specs/${feature}/design.md not found`);
  else
    for (const n of spec.risks)
      if (!new RegExp(`^##\\s+Risk:?\\s+item\\s+${n}\\b`, 'mi').test(design)) errors.push(`design.md: declared risk item ${n} has no "## Risk: item ${n} (...)" section`);
  const live = spec.reqs.filter((r) => r.delta !== 'REMOVED');
  const coverage = ledger ? [...ledger.keys()].map((s) => ({ s, ids: live.filter((r) => r.sources.includes(s)).map((r) => r.id) })) : [];
  for (const c of coverage) if (!c.ids.length) warnings.push(`${c.s} is not cited by any requirement`);
  for (const r of live) if (r.proposed) warnings.push(`${r.id} is Source: proposed — it binds only once approved`);
  return { errors, warnings, flags, coverage, spec };
}

// ---------- living spec: docs/specs/capabilities/<cap>.md ----------

export function parseCapability(text) {
  const cap = { active: new Map(), removed: new Map() };
  if (text == null) return cap;
  let section = null;
  let cur = null;
  const push = () => {
    if (cur) (section === 'removed' ? cap.removed : cap.active).set(cur.id, cur);
    cur = null;
  };
  for (const raw of normalizeText(text).split('\n')) {
    if (/^##\s/.test(raw) && !raw.startsWith('###')) {
      push();
      section = /^##\s+Removed\b/i.test(raw) ? 'removed' : /^##\s+Requirements\b/i.test(raw) ? 'active' : null;
      continue;
    }
    const h3 = /^###\s+(\S+)/.exec(raw);
    if (h3) {
      push();
      if (section && ID_RE.test(h3[1])) cur = { id: h3[1], lines: [], fields: {} };
      continue;
    }
    if (!cur) continue;
    const f = FIELD_RE.exec(raw.trim());
    if (f) cur.fields[f[1].toLowerCase()] = f[2].trim();
    else if (raw.trim()) cur.lines.push(raw.trim());
  }
  push();
  return cap;
}

// ID reuse and missing targets for a feature's deltas against the current living spec.
export function deltaErrors(capText, spec, feature) {
  const cap = parseCapability(capText);
  const errors = [];
  for (const r of spec.reqs) {
    const owner = cap.active.get(r.id)?.fields.feature || cap.removed.get(r.id)?.fields.feature;
    const ours = owner && owner.split(/\s/)[0] === feature;
    if (r.delta === 'ADDED' && (cap.active.has(r.id) || cap.removed.has(r.id)) && !ours) errors.push(`${r.id} is reused: it already exists in the living spec`);
    if (r.delta === 'MODIFIED' && !cap.active.has(r.id)) errors.push(`${r.id} is MODIFIED but not an active requirement of the living spec`);
    if (r.delta === 'REMOVED' && !cap.active.has(r.id) && !(cap.removed.has(r.id) && ours)) errors.push(`${r.id} is REMOVED but not an active requirement of the living spec`);
  }
  return errors;
}

function block(id, lines) {
  return [`### ${id}`, ...lines, ''];
}

export function mergeCapability(capText, spec, feature, date) {
  const cap = parseCapability(capText);
  for (const r of spec.reqs) {
    if (r.delta === 'REMOVED') {
      cap.active.delete(r.id);
      cap.removed.set(r.id, { id: r.id, lines: [], fields: { reason: r.fields.reason, migration: r.fields.migration, feature: `${feature} (${date})` } });
      continue;
    }
    const fields = { source: r.proposed ? 'proposed' : r.sources.join(', '), feature: `${feature} (${date})` };
    if (r.kind !== 'behavioral') fields.kind = r.kind;
    cap.active.set(r.id, { id: r.id, lines: [r.text], fields });
  }
  const byNumber = (a, b) => Number(a.split('-R')[1]) - Number(b.split('-R')[1]);
  const label = { source: 'Source', kind: 'Kind', feature: 'Feature', reason: 'Reason', migration: 'Migration' };
  const render = (e) => block(e.id, [...e.lines, ...Object.entries(e.fields).filter(([, v]) => v).map(([k, v]) => `${label[k] || k}: ${v}`)]);
  const out = [`# Capability: ${spec.capability}`, '', '<!-- Written only by sdd.mjs close. Do not edit by hand. -->', '', '## Requirements', ''];
  for (const id of [...cap.active.keys()].sort(byNumber)) out.push(...render(cap.active.get(id)));
  out.push('## Removed', '');
  for (const id of [...cap.removed.keys()].sort(byNumber)) out.push(...render(cap.removed.get(id)));
  return `${out.join('\n').replace(/\n+$/, '')}\n`;
}

// True when every delta of the spec is reflected in the living spec, attributed to this feature.
export function isMerged(capText, spec, feature) {
  const cap = parseCapability(capText);
  return spec.reqs.every((r) => {
    if (r.delta === 'REMOVED') return !cap.active.has(r.id) && cap.removed.has(r.id);
    const e = cap.active.get(r.id);
    return e && e.lines.join(' ') === r.text && (e.fields.feature || '').split(/\s/)[0] === feature;
  });
}

// ---------- risk paths (sdd.config.json "risk_paths": { "<item>": ["glob", "folder/"] }) ----------

// Changed files that touch a risk item's paths while the spec does not declare that item.
export function undeclaredRiskPaths(changed, riskPaths, declared) {
  const matches = (f, p) => path.posix.matchesGlob(f, p.endsWith('/') ? `${p}**` : p);
  return Object.entries(riskPaths || {}).flatMap(([item, globs]) =>
    declared.includes(Number(item)) ? [] : changed.filter((f) => (globs || []).some((p) => p && matches(f, p))).map((f) => `${f} touches risk item ${item} (not declared)`),
  );
}

// ---------- Engram mirror blocks (same shape as flow.mjs mirror-text) ----------

const SECRETS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED PRIVATE KEY]'],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, '[REDACTED]'],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, '[REDACTED]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED]'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, '[REDACTED]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[REDACTED]'],
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:)[^\s@/]+@/gi, '$1[REDACTED]@'],
  [/(\b(?:password|passwd|secret|token|api[_-]?key|private[_-]?key|client[_-]?secret|access[_-]?key)\b["']?\s*[:=]\s*)(["']?)[^\s"'`]+\2/gi, '$1[REDACTED]'],
];

export const redact = (text) => SECRETS.reduce((t, [re, to]) => t.replace(re, to), text);
export const mirrorBody = (text) => `${redact(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/\s+$/, '')}\n`;
export const mirrorSha = (body) => createHash('sha256').update(body, 'utf8').digest('hex');
export const formatBlock = (b) => `=== key: ${b.key} sha256: ${b.sha} ===\n${b.body}`;
