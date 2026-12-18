#!/usr/bin/env bash
set -euo pipefail
job=$1
root=$(cd -- "$(dirname -- "$0")" && pwd -P)
[[ $PWD == "$job/stage" && $R465_LANE == witness ]]
exec /usr/bin/python3 -I "$root/acquire.py" "$job" "$root"
