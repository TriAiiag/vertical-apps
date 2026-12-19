#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' 'R465_L1_STAGE=wrapper_start'
job=$1
root=$(cd -- "$(dirname -- "$0")" && pwd -P)
[[ $PWD == "$job/stage" && $R465_LANE == witness ]]
exec /usr/bin/env -u _ /usr/bin/python3 -I "$root/witness-run.py" "$job" "$root"
