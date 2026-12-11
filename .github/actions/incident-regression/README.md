# Incident regression check

This GitHub Action uses testdelta to run one named Node regression test on old and fixed code. It also checks whether normal CI discovers the specified file. A failed assertion with the expected message is required on old code. The fixed code must execute and pass that same named test. A skipped test, empty suite, setup error, timeout, and different assertion all fail verification.

## Install in a repository

Copy this directory to .github/actions/incident-regression. The example workflow step in examples/vertical-apps.yml can be added to the existing gateway test job after dependency installation. Use the same Jest configuration, project directory, selection flags, and environment as the normal CI test command when generating the discovery JSON. Discovery mode checks file selection. Keep the actual Jest execution step for test results.

## Prove a specific fix

Use Node 22 or newer for the historical test commands. Checkout with full history and the fixed revision as HEAD. Set the action inputs below and give your test a descriptive name. Use a dedicated assertion message without line breaks in the regression test. The test file must contain one top-level node:test case and be added or modified by the fix. Proof mode currently supports Node's TAP reporter. A Jest test can be checked in discovery mode.

    - uses: ./.github/actions/incident-regression
      with:
        mode: prove
        base: <full SHA of the old commit>
        test-file: tests/order-retry.test.cjs
        test-name: retry preserves the order identity
        assertion: ORDER_RETRY_IDENTITY
        discovery-file: ${{ runner.temp }}/ci-discovery.json

The test file path in proof mode uses ASCII letters, digits, dots, underscores, hyphens and slash separators. Discovery mode also handles bracketed route directories. The discovery file must be a JSON array of absolute paths or paths relative to the repository root and generated for the checked-out commit. When test dependencies are needed in the historical worktrees, set setup-command in the reviewed workflow, for example npm ci --ignore-scripts.

The Action executes checked-out code. Use a secret-free pull_request job with contents read permission and checkout credential persistence disabled. Keep the incident inputs and the expected assertion under review. The output explains the observed test behavior. It does not defend against a test intentionally forging runner output.

## Local execution

The GitHub Actions runner invokes index.mjs with the declared inputs. For local testing, set GITHUB_WORKSPACE to the checkout path, INPUT_TEST-FILE to the selected test, and INPUT_DISCOVERY-FILE to the generated list. Set INPUT_MODE to discovery or supply INPUT_BASE, INPUT_TEST-NAME, and INPUT_ASSERTION for proof. Use tooling that allows hyphens in environment keys, such as a Python subprocess environment mapping.

The vendor directory contains unmodified JavaScript built from testdelta 0.1.1 commit 77cc524c705e994c7dbed26c1b3b982aa485d769. Its MIT license is included. The Action needs no package download at runtime.
