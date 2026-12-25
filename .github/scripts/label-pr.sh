#!/usr/bin/env bash
# Adds the release notes category label to a pull request, based on its title.
# Changes nothing when the PR already has a category label or the title matches no category.
# Usage: label-pr.sh <pr-number>
set -euo pipefail
shopt -s nocasematch

readonly FEATURE_LABEL="enhancement"
readonly FIX_LABEL="bug"
readonly WORD_END='([^[:alnum:]_]|$)'
readonly FEATURE_TITLE="^(feat(\([^)]*\))?!?:|(add|introduce|implement|support|enable|ship|enhance|improve|automate|create|allow)s?$WORD_END)"
readonly FIX_TITLE="^(fix(\([^)]*\))?!?:|(fix(es)?|(resolve|correct|prevent|restore|harden)s?)$WORD_END)"

pr_number="$1"

has_category=$(gh pr view "$pr_number" --json labels \
  --jq "any(.labels[].name; . == \"$FEATURE_LABEL\" or . == \"$FIX_LABEL\")")
if [[ "$has_category" == "true" ]]; then
  echo "PR #$pr_number already has a category label."
  exit 0
fi

title=$(gh pr view "$pr_number" --json title --jq .title)
if [[ "$title" =~ $FEATURE_TITLE ]]; then
  label="$FEATURE_LABEL"
elif [[ "$title" =~ $FIX_TITLE ]]; then
  label="$FIX_LABEL"
else
  echo "PR #$pr_number matches no category and will be listed under Other."
  exit 0
fi

gh api "repos/{owner}/{repo}/issues/$pr_number/labels" -f "labels[]=$label" --silent
echo "Labelled PR #$pr_number as $label."
