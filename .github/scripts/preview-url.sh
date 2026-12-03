#!/usr/bin/env bash
# Waits for Vercel's preview of the commit $SHA and writes its address to $GITHUB_OUTPUT as `url`
# (#286). Vercel reports a preview only through the commit's status, whose link is its dashboard;
# the preview's own address is in the summary of its "Vercel Preview Comments" check.
set -euo pipefail

for _ in $(seq 1 60); do
  state=$(gh api "repos/$GITHUB_REPOSITORY/commits/$SHA/status" \
    --jq '[.statuses[] | select(.context == "Vercel")][0].state // ""')
  case "$state" in
    success)
      host=$(gh api "repos/$GITHUB_REPOSITORY/commits/$SHA/check-runs" \
        --jq '.check_runs[] | select(.name == "Vercel Preview Comments") | .output.summary // ""' |
        grep -oE 'buzzkill-git-[a-z0-9-]+\.vercel\.app' | head -n 1 || true)
      if [ -n "$host" ]; then
        echo "url=https://$host/" >>"$GITHUB_OUTPUT"
        echo "The preview: https://$host/"
        exit 0
      fi
      ;;
    failure | error)
      echo "Vercel's deployment of $SHA failed." >&2
      exit 1
      ;;
  esac
  sleep 10
done

echo "No preview of $SHA after 10 minutes." >&2
exit 1
