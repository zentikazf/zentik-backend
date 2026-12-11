#!/usr/bin/env node
// sdd.mjs: the per-feature SDD gate of cto-flow. Node 24, standard library only.
// approve and waive run only in the user's own interactive terminal: they refuse when stdin or
// stdout is not a TTY and when CLAUDECODE is set (checked here and again inside the cores, so
// importing the cores directly refuses too). There is no flag or env var that bypasses this.
import { createInterface } from 'node:readline/promises';
import {
  SddError,
  approveCore,
  cmdCanary,
  cmdCheck,
  cmdClose,
  cmdEvidence,
  cmdInit,
  cmdLint,
  cmdMirrorText,
  cmdStatus,
  terminalOnly,
  waiveCore,
} from './lib/sdd-commands.mjs';

const USAGE = `usage: node sdd.mjs <command>

  init <feature|_project>    open the gate on this branch (needs the cto-flow-gates heartbeat)
  status                     gate state, approve command, iteration header, reports, pending Engram copies
  lint <feature>             spec lint, injected-text flags and S# coverage
  approve <feature>          the user only, in their own terminal: commit, hash and approve the spec
  waive <feature> <row>      the user only, in their own terminal: close an Unverified row
  evidence <feature>         run the tests at HEAD and at base_sha; write verify.md and the verifier input
  close <feature>            check approval, evidence, verdict and rows; merge deltas into the living spec
  check <feature>            full local re-check (sdd-check); alias: ci
  canary [--file <path>]     read-only: ODD anchor phrases and the routing block in ~/.claude/CLAUDE.md
  mirror-text <feature>      redacted text of the approved spec for Engram, one block per key`;

const out = (s) => process.stdout.write(`${s}\n`);
const err = (s) => process.stderr.write(`${s}\n`);

function usage(message) {
  throw new SddError(`${message ? `${message}\n\n` : ''}${USAGE}`, 2);
}

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

async function approve(feature) {
  terminalOnly('approve');
  await approveCore({
    cwd: process.cwd(),
    feature,
    confirm: async ({ diff, first, flags, warnings, code }) => {
      out(first ? `Normative text to approve for "${feature}":\n` : `Normative changes since the last approval of "${feature}":\n`);
      out(diff);
      for (const w of warnings) out(`WARN ${w}`);
      for (const f of flags) out(`FLAG ${f}`);
      out(`\nTo approve exactly this text, type the one-time code ${code}`);
      return ask('code> ');
    },
  });
  out(`Approved "${feature}". The approval is committed in docs/specs/${feature}/sdd.json.`);
}

async function waive(feature, row) {
  terminalOnly('waive');
  await waiveCore({
    cwd: process.cwd(),
    feature,
    row,
    confirm: async ({ current, code }) => {
      out(`${row} is "${current}".`);
      const reason = await ask('Reason for the waiver> ');
      out(`To waive ${row}, type the one-time code ${code}`);
      return { reason, typed: await ask('code> ') };
    },
  });
  out(`Waived ${row} in "${feature}".`);
}

async function main(argv) {
  const [sub, ...args] = argv;
  const one = () => {
    if (args.length !== 1) usage(`${sub} takes exactly one feature name`);
    return args[0];
  };
  switch (sub) {
    case 'init':
      return cmdInit(process.cwd(), one(), out);
    case 'status':
      if (args.length) usage('status takes no arguments');
      return cmdStatus(process.cwd(), out);
    case 'lint':
      return cmdLint(process.cwd(), one(), out);
    case 'approve':
      await approve(one());
      return 0;
    case 'waive':
      if (args.length !== 2) usage('waive takes a feature and a row ID');
      await waive(args[0], args[1]);
      return 0;
    case 'evidence':
      return cmdEvidence(process.cwd(), one(), out);
    case 'close':
      return cmdClose(process.cwd(), one(), out);
    case 'check':
    case 'ci':
      return cmdCheck(process.cwd(), one(), out);
    case 'canary': {
      if (args.length && !(args.length === 2 && args[0] === '--file')) usage('canary takes only --file <path>');
      return cmdCanary(args[1], out);
    }
    case 'mirror-text':
      return cmdMirrorText(process.cwd(), one(), out, err);
    case undefined:
      return usage('missing command');
    case '-h':
    case '--help':
    case 'help':
      out(USAGE);
      return 0;
    default:
      return usage(`unknown command "${sub}"`);
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code ?? 0;
  },
  (e) => {
    if (e instanceof SddError) {
      err(`sdd: ${e.message}`);
      process.exitCode = e.code;
    } else {
      err(`sdd: unexpected error: ${e.stack || e}`);
      process.exitCode = 1;
    }
  },
);
