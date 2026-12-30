#!/usr/bin/env bash
# Decides whether this run needs the code checks (ADR-0038). Prints
# `code=true|false`, `tree=<hash>` and a `reason=` for $GITHUB_OUTPUT.
#
# Every doubt ends in code=true: an error here may cost minutes, never a check.
#
# Needs EVENT, REPO, GH_TOKEN, and a checkout of depth 2 or more.
set -euo pipefail

decide() { echo "tree=$tree"; echo "code=$1"; echo "reason=$2"; exit 0; }
tree=$(git rev-parse 'HEAD^{tree}')

# Documents: nothing outside this list may be skipped, because no test, build or
# image reads these paths. The workflow, compose files and nginx are not
# documents. Nor are knowledge/architecture and knowledge/domains: the backend's
# architecture.spec.ts compares them with the code. A test that starts reading
# another document has to be named here too.
only_documents() {
  local files
  files=$(git diff --name-only --no-renames "$1" HEAD) || return 1
  [ -n "$files" ] || return 1
  if grep -qE '^knowledge/(architecture|domains)/' <<<"$files"; then return 1; fi
  ! grep -qvE '^(knowledge/.+|docs/.+\.md|deploy/[^/]+\.md|[^/]+\.md)$' <<<"$files"
}

# Has a pull request run already passed on exactly these files? The marker's
# name is the hash of the whole tree, so one changed byte gives another name.
# The run behind it must be this workflow, from this repository, and green.
already_passed() {
  local runs run
  runs=$(gh api "repos/$REPO/actions/artifacts?name=ci-passed-$tree&per_page=20" --jq '
    .artifacts[] | select(.expired | not) | .workflow_run
    | select(.head_repository_id == .repository_id) | .id') || return 1
  for run in $runs; do
    if [ "$(gh api "repos/$REPO/actions/runs/$run" --jq '
        "\(.conclusion) \(.event) \(.path | split("@")[0])"')" = \
        'success pull_request .github/workflows/ci.yml' ]; then
      return 0
    fi
  done
  return 1
}

# Did main's own run pass on the commit this change starts from? Otherwise a
# change to documents would turn a red main green.
main_is_green() {
  [ "$(gh api "repos/$REPO/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=$(git rev-parse 'HEAD^1')&per_page=1" \
    --jq '.workflow_runs[0].conclusion')" = success ]
}

case "$EVENT" in
  pull_request)
    # HEAD is the merge of the pull request into main; HEAD^1 is main.
    if ! only_documents 'HEAD^1'; then decide true 'code changed'; fi
    if ! main_is_green; then decide true 'only documents changed, but main has not passed'; fi
    decide false 'only documents changed'
    ;;
  push)
    if already_passed; then decide false 'these exact files passed on the pull request'; fi
    decide true 'these files have not passed before'
    ;;
  *) decide true "a full run was asked for ($EVENT)" ;;
esac
