#!/bin/sh
# run eval.js once per recording condition in parallel: sh test/pitch/par.sh dev notes
cd "$(dirname "$0")/../.."
for c in clean noise room ipad; do node test/pitch/eval.js "$@" --cond=$c > /tmp/kg_eval_$c.txt 2>&1 & done
wait
for c in clean noise room ipad; do grep -v "^   \| ALL " /tmp/kg_eval_$c.txt; done | sort -s -k1,1
