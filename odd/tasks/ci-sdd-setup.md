# ci-sdd-setup

Objective: turn on cto-flow SDD in Zentik, add GitHub Actions CI (tests, build, sdd-check) to zentik-backend and zentik, and move to a PR-based flow.
Branches: zentik-backend `chore/ci-sdd-setup`, zentik `chore/ci-setup` (both cut from develop). Delivery: single PR per repo. Runners: Jest + jest-junit (backend), node:test (front).

## Specs

- S1: cto-flow SDD active in Zentik: "que este activo nomas… que la ia me pueda recomendar tambien el sdd pero el correcto ya del cto-flow".
- S2: CI with sdd-check, reusing the pedidos recipe: "la verdad que estaría bueno que agregemos el worflow de github acción, lo arme en pedidos listo para poder usarlo en la proxima, lo deje listo, aca ya vamos a utilizar".
- S3: no more direct pushes to develop: "debemos a empezar a trabajar correctamente no como lo tenemos ahora sin PR directo a develop".
- S4: the PR flow, approved verbatim ("esto esta correcto"):
  - "Todo cambio va en una rama feat/* o fix/* con PR a develop, y de develop a main también por PR."
  - "En cada PR, el CI corre tests, build y sdd-check."
  - "Vos activás en GitHub la protección de develop y main: sin push directo y con los checks obligatorios."
  - "Yo actualizo zentikk/CLAUDE.md y mi memoria: se termina el \"push directo a develop\"."
- S5: the approved steps ("si porfavor"):
  1. Point `origin/HEAD` to develop in zentik-backend and zentik.
  2. Update zentikk/CLAUDE.md and memory with the PR flow and the cto-flow doc locations.
  3. In zentik-backend, branch `chore/sdd-setup`: jest-junit devDependency plus `docs/specs/sdd.config.json`.
  4. CI workflow with tests, build and sdd-check, backend first, then the front.
  5. A full smoke run on a throwaway branch, approved by the owner in PowerShell.

## Tasks

| ID | Specs | Route | Status | Evidence |
|---|---|---|---|---|
| T1 | S3, S5.1 | inline | done | `git symbolic-ref refs/remotes/origin/HEAD` = `refs/remotes/origin/develop` in both repos (local ref, no commit) |
| T2 | S1, S4, S5.2 | inline | done | zentikk/CLAUDE.md (not a git repo): cto-flow exception, PR flow, cto-flow section; memory `feedback_git_workflow` + MEMORY.md index |
| T3 | S1, S5.3 | inline | done | jest-junit 17.0.0 added with pnpm 9.15.0 (`--lockfile-only` in a scratch copy: pnpm 9 refuses the pnpm-10 node_modules); `npx pnpm@9.15.0 install --frozen-lockfile` exit 0; `pnpm exec jest --ci --reporters=default --reporters=jest-junit`: 120 suites, 1768 tests pass, junit.xml has 1768 testcases with `file=`; junit.xml ignored |
| T4 | S2, S4, S5.4 | inline | done | `.github/workflows/ci.yml` (jobs test, build, sdd-check; pnpm 9.15.0, node 20) + `tools/cto-flow/bin` copied from cto-flow 956b190. Simulated in a `node:20` Linux container without `.env`: frozen install ok, `jest --ci` 1768/1768 pass, `pnpm build` exit 0, no specs so sdd-check skips, `sdd.mjs help` runs. YAML parses. Commit 9ddcc85; RDD review (risk, resilience) approved and acknowledged, lineage review-d4552358784f0546. The sdd-check fix from L5 is in the next commit |
| T5 | S2, S4, S5.4 | inline | done | zentik branch `chore/ci-setup`: `.github/workflows/ci.yml` (test `node --test`, build `pnpm build`, the same sdd-check as the backend) + `tools/cto-flow/bin`. Simulated in a `node:20` container: frozen install ok, 134/134 tests pass, `next build` exit 0, `sdd.mjs help` runs |
| T6 | S1, S5.5 | inline + owner | pending | smoke on `feat/sdd-smoke` cut from develop after T3/T4 are merged |
| T7 | S4 | owner | pending | push + PRs; branch protection on develop and main with the CI checks required |

## Log

- L1 (2026-12-10, user, verbatim): "si porfavor", approving steps 1-5 of S5.
- L2: the branch is `chore/ci-sdd-setup`, not the `chore/sdd-setup` named in S5.3, because the branch also carries the CI.
- L3: the smoke (T6) runs after the setup reaches develop. The base run of `sdd.mjs evidence` uses the package.json at base_sha. Before the merge, that file has no `jest-junit` config, so the base report would lack the `file` attribute and its test keys would not match HEAD's.
- L4: risk item 5 (new devDependency, CI). The lockfile is written and checked with pnpm 9.15.0, the version the Dockerfile pins (`--frozen-lockfile`).
- L5: two advisory findings from the RDD review of 9ddcc85, the same ones pedidos has:
  - R1 (risk) and R4 (resilience): the pedidos-style sdd-check never verifies anything. It skips every spec marked `closed`, and an open spec always fails "living spec". A PR could also set `status` to `closed` by hand and skip the check.
  - The fix: sdd-check runs only on PRs, against the PR head commit instead of the merge commit, and runs the full `sdd.mjs check` on every spec whose `docs/specs/<f>/sdd.json` the PR touches (`git diff origin/<base>...HEAD`), whatever its status.
  - Why the head commit: `codeFingerprint` is `git ls-tree` of the commit, so it does not depend on the OS or line endings. The merge commit would also contain what develop gained since the branch was cut.
  - The detection was tested in a scratch repo: a PR adding a spec lists it, a PR without specs lists nothing, and a spec added then removed on the branch is not listed.
  - pedidos still has the old recipe.
- L6: the third finding is informational: the checker calls `path.posix.matchesGlob`, which needs Node 20.17 or later. CI's `node-version: '20'` installs the latest 20.x (20.20.2 in the container).
- L7: commit 396643e. RDD review (risk, resilience) approved and acknowledged, with advisory findings. Three of them are fixed in the next commit, in both repos:
  - Detection failed open: a failing `git diff` inside a pipe gave an empty list and a green job. Now `set -euo pipefail` is set and the diff goes into a variable.
  - Only `sdd.json` counted: now any file under `docs/specs/<f>/` counts, except `capabilities/`.
  - Feature names were unvalidated and a deleted spec blocked the PR with no way out: names must match `^([a-z0-9][a-z0-9-]*|_project)$` or the job fails; a spec deleted in the PR gets a warning and is not checked.
  - Tested in a scratch repo with 8 cases: added → alpha; text only → beta; capability, config or code only → none; deleted → warning, none; `bad name` → exit 1; bad base ref → exit 128.
- L8: commit edb519b. RDD review (risk, resilience) approved and acknowledged. Two advisory findings are fixed in the next commit, in both repos:
  - Removing only `sdd.json` skipped the check. Now a spec is skipped only when its whole folder is gone at HEAD. A folder left without `sdd.json` goes to the checker, which fails: `docs/specs/gamma/sdd.json not found`, exit 1.
  - The awk/sort process substitution was not checked by pipefail. The list now goes into a variable before the loop.
  - Kept as is, and noted in the workflow comment: editing a closed spec's folder in a later PR re-runs the full check. Approved text is not edited; the living spec is `capabilities/`.
  - Nine scratch-repo cases pass, including `partial`: removing only `sdd.json` lists the spec.
- L9: commit 07d4a81. RDD review approved with no findings. The front review (review-593d3f1da342067d, slice develop..38db9c9) found one CRITICAL, R4-main-promotion-fingerprint-deadlock, and it applies to both repos:
  - A develop→main promotion PR diffs against main, so it re-selects every spec closed on develop since the last release.
  - Their `verdict` is bound to the code fingerprint of the commit where each spec closed, so the promotion would always fail.
  - Fix: sdd-check runs only on PRs whose base is develop. A job skipped by `if` counts as success for required checks.
  - Front: commit bf048ff. The correction plan was 12 lines, the actual change 8. The targeted validation approved it, and it was acknowledged.
  - Backend: the next commit.
- L10: advisory findings left from the front review. They concern the cto-flow checker itself, so they are owner follow-ups, not part of this change:
  - mutable action tags (`@v4`);
  - the gate attests itself (sdd.json is PR-controlled);
  - the approval record is not authenticated;
  - risk paths fail open in the checker;
  - init can leave partial state.
- L11: commit be6f131. RDD review approved and acknowledged, with one advisory from both lenses: a direct PR to main, such as a hotfix, also skipped sdd-check.
  - The next commit, in both repos, skips only the promotion: `!(github.base_ref == 'main' && github.head_ref == 'develop')`.
  - This is the last iteration on the workflow. Further advisory findings are reported, not fixed.
- L12: the independent verifier (task-end, risk item 5). Verdict: S1, S2 and S4 PASS; S3 FAIL and S5 FAIL via S5.2; S5.5 is pending by design (T6/T7).
  - What it re-ran:
    - Docker: backend 1768/1768, front 134/134.
    - pnpm 9.15.0 `--frozen-lockfile --lockfile-only` exit 0, with a negative control that exits 1.
    - The vendored files `cmp` identical to 956b190.
    - Detection: 15 cases.
  - Blocker B1: memory `feedback_spec_sessions_mode.md` still said "commit/push a `develop`" in three places, against S4.
    - Fixed in one correction batch.
    - Recheck: `grep -n -E "push a .develop|develop, nunca main"` on that file returns nothing. The remaining matches in other memory files are history.
  - Advisories fixed in the next commit, in both repos:
    - A1: `git diff` follows renames, so a file moved out of a spec folder skipped that spec. Now `--no-renames`. Tested: 11 cases, including move to `capabilities/` → `beta`, and move to another spec → `beta gamma`.
    - A3: `cancel-in-progress` now applies only to PRs, so merge runs on develop and main are not cancelled.
  - A2 fixed in zentikk/CLAUDE.md: the PR-flow line now says sdd-check is skipped on the develop→main promotion. `chore/*` is kept next to feat/fix: it is what this change uses, and it is reported to the owner.
  - Not done:
    - A4: the front has no `sdd.config.json`; that matches the design, specs go in the backend.
    - A5: `@smithy/smithy-client` 4.12.7 is deprecated; it predates this change.
    - A6: the vendored checker reports version `unknown`; this does not affect `check`.
- L13: commits ea56a8d (backend) and 8ce8b9b (front). Both RDD reviews were approved and acknowledged, with one advisory: with a per-ref group, a pending push run can still be replaced by a newer one, so "cada merge corre completo" was not true.
  - Fix, in the next commit: the concurrency group is the ref for PRs and the commit SHA for pushes, with `cancel-in-progress: true`.
  - This is the last workflow change. Later advisories are reported to the owner, not fixed here.
- L14: commits bfdf500 (backend) and 9445ff2 (front). Both RDD reviews were approved and acknowledged.
  - Open advisory, not fixed: with a SHA-only group for pushes, a fast-forward of develop into main (same SHA) would cancel the develop run. PR merges create a merge or squash commit with a new SHA, so the agreed flow does not reach it. The fix, if ever needed: key pushes on `ref` + `sha`.
  - Final state:
    - backend `chore/ci-sdd-setup` = 448f52d..bfdf500 + this ledger commit;
    - front `chore/ci-setup` = 7fe9f88..9445ff2.
    - Nothing is pushed.
  - Next:
    - T7: owner OK to push and open both PRs to develop. After the first CI run, the owner marks `test`, `build` and `sdd-check` as required checks on develop and main.
    - T6: after the merge, a smoke run on `feat/sdd-smoke`.
- L15 (2026-12-10, user): "ok" to option 3A. `chore/*` branches are part of the PR flow next to feat/* and fix/*, for work with no product change (CI, dependencies, docs). The owner gave the OK to push both branches and open their PRs to develop.
- L16: cumulative RDD reviews of the whole CI range, run at the owner's request ("haz la revisión, y la del front"). Both were approved and acknowledged:
  - backend 9ddcc85..e12285a (lineage review-2e1c8d0cdeaa7ceb);
  - front 7fe9f88..9445ff2. Its first run hit a gentle-ai `operation_timeout` while both reviews ran at once; the exact START was replayed and the review finished.
  - Advisories, none fixed:
    - WARNING, both repos: the promotion skip matches branch names only, so a PR into main from a fork branch named `develop` skips sdd-check. Hardening: also require `github.event.pull_request.head.repo.full_name == github.repository`.
    - WARNING: a later PR that touches a closed spec folder, or a main -> develop back-merge after a hotfix that closed a spec, re-runs the check and fails every time. The only exit is to delete the folder or re-close the spec. This is inferred from the workflow comments; the checker was not part of the candidate.
    - WARNING: the same SHA pushed to develop and main cancels one of the two runs (already in L14).
    - WARNING, backend: the detection script has no automated test in the repo; the scratch-repo cases are manual.
    - WARNING, front: a changed folder under docs/specs/ whose name does not match the pattern fails the job. No such folder exists today.
    - SUGGESTION: L5, L9, L11 and L12-A3 are superseded by later entries; `_project` is not explained in the workflow; deleting a whole spec folder only leaves a warning.
- L17: the push failed: the active gh account's token lacks the `workflow` scope. The owner ran `gh auth refresh`, but the scope landed on another gh account. Pending the owner's choice.
- L18 (2026-12-10, user): "deberíamos arreglar lo que sería un pr desde develop a main". Commits 2f1b50c (backend) and cffd522 (front): the sdd-check skip applies only when the head is the `develop` branch of this same repo (`github.event.pull_request.head.repo.full_name == github.repository`). A truth table of 5 cases passes: promotion skips; a fork's develop, a hotfix to main and a PR to develop run; a push skips.
  - RDD reviews, granted by the owner ("revisar el cambio"):
    - backend 2f1b50c: approved and acknowledged, no findings;
    - front bf048ff..cffd522: approved and acknowledged.
  - Advisories, not fixed:
    - A PR to main from any other same-repo branch carrying specs already closed on develop, such as a release branch, runs sdd-check and fails. `develop` is the only promotion head.
    - The same-SHA push cancel (L14).
  - The owner re-ran `gh auth refresh` as josueFariasVega; the `workflow` scope is confirmed on the account git uses.

