#!/usr/bin/env bash
# Fails the job when the config is looser than at the base. It also fails when the report could not
# be made, because then nothing shows that the config did not change. An event with no base commit
# passes. ACCEPT_LOOSENING is `true` for a pull request with the label "layerscope: accept
# loosening": the label accepts a looser config, not a missing report.
# REPORT_DIR is the folder of drift.sh. This step runs after the comment step, so the comment is
# posted first.
set -euo pipefail

dir="${REPORT_DIR:-}"
state=failed
if [ -n "$dir" ] && [ -f "$dir/state" ]; then state="$(cat "$dir/state")"; fi

if [ -n "$dir" ] && [ -f "$dir/loosened" ]; then
  base="$(cat "$dir/loosened")"
  base="${base//%/%25}"
  base="${base//$'\r'/%0D}"
  base="${base//$'\n'/%0A}"
  if [ "${ACCEPT_LOOSENING:-}" = true ] && [ "$state" = report ]; then
    echo "::notice title=layerscope drift::The config is looser than at $base. The pull request has the label \"layerscope: accept loosening\", so this step passes."
    exit 0
  fi
  echo "::error title=layerscope drift::The config is looser than at $base. See the drift report in the job summary. On a pull request, the label \"layerscope: accept loosening\" accepts it."
  exit 1
fi
if [ -n "$dir" ] && [ -f "$dir/nobase" ]; then
  echo '::notice title=layerscope drift::fail-on-loosening: this event has no base commit, so there is nothing to compare.'
  exit 0
fi
if [ "$state" != report ]; then
  echo '::error title=layerscope drift::fail-on-loosening is on, but the drift report could not be made, so nothing shows that the config did not get looser. See the drift step above.'
  exit 1
fi
