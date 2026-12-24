#!/usr/bin/env bash
# Waits for Vercel's preview of the commit $SHA of the pull request $PR and writes its address to
# $GITHUB_OUTPUT as `url` (#286). Vercel reports a preview only through the commit's status, whose
# link is its dashboard. The preview's own address is in Vercel's comment on the pull request, and
# sometimes in the summary of its "Vercel Preview Comments" check, which does not always carry it.
# With a second project in the repository, the Storybook (#356), Vercel names each project's status
# after it, with an en dash (#381).
set -euo pipefail

status="Vercel – buzzkill"

for _ in $(seq 1 60); do
  state=$(gh api "repos/$GITHUB_REPOSITORY/commits/$SHA/status" \
    --jq "[.statuses[] | select(.context == \"$status\")][0].state // \"\"")
  case "$state" in
    success)
      host=$(
        {
          gh api "repos/$GITHUB_REPOSITORY/issues/$PR/comments" \
            --jq '.[] | select(.user.login | startswith("vercel")) | .body'
          gh api "repos/$GITHUB_REPOSITORY/commits/$SHA/check-runs" \
            --jq '.check_runs[] | select(.name == "Vercel Preview Comments") | .output.summary // ""'
        } | grep -oE 'buzzkill-git-[a-z0-9-]+\.vercel\.app' | head -n 1 || true
      )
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
