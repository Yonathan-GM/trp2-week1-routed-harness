#!/usr/bin/env bash
# Probe a provider's prompt-cache lifetime by sending the same ~8k-token prompt after growing gaps.
# Each call refreshes the cache, so each gap is measured from the previous call.
# Writes one JSONL line per call (time, gap, HTTP status, usage) and never the key.
#
# Usage: scripts/probe_cache_lifetime.sh <model> <out.jsonl> [gap_s ...]
#   default gaps: 60 300 600   (4 calls total, max 5 output tokens each)
# Needs NVIDIA_API_KEY in the environment (OpenAI-compatible endpoint below).
set -euo pipefail
MODEL=${1:?model}; OUT=${2:?out.jsonl}; shift 2
GAPS=("$@"); [ ${#GAPS[@]} -eq 0 ] && GAPS=(60 300 600)
URL=https://integrate.api.nvidia.com/v1/chat/completions
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
NONCE=$(date +%s%N)   # fresh prefix, so earlier probes cannot already be cached
python3 -I -c 'import json,sys; m,n=sys.argv[1],sys.argv[2]
print(json.dumps({"model":m,"max_tokens":5,"messages":[{"role":"system","content":f"Probe {n}. "+" ".join(f"Fact {i}: the value of item {i} is {i*7}." for i in range(400))},{"role":"user","content":"Say hi"}]}))' "$MODEL" "$NONCE" > "$TMP/req.json"

call() { # $1 = gap before this call
  local code; code=$(curl -s -o "$TMP/out.json" -w '%{http_code}' "$URL" \
    -H @<(printf 'Authorization: Bearer %s\n' "$NVIDIA_API_KEY") -H 'Content-Type: application/json' \
    --data-binary @"$TMP/req.json")
  python3 -I -c 'import json,sys,datetime
code,gap,model,path=sys.argv[1],int(sys.argv[2]),sys.argv[3],sys.argv[4]
try: d=json.load(open(path))
except Exception: d={}
u=d.get("usage") or {}
print(json.dumps({"t":datetime.datetime.now(datetime.timezone.utc).isoformat(),"model":model,"gap_s":gap,"http":int(code),
  "prompt_tokens":u.get("prompt_tokens"),"cached_tokens":(u.get("prompt_tokens_details") or {}).get("cached_tokens"),
  "error":None if u else str(d.get("detail") or d.get("error") or d.get("title"))[:200]}))' "$code" "$1" "$MODEL" "$TMP/out.json" >> "$OUT"
}
call 0
for g in "${GAPS[@]}"; do sleep "$g"; call "$g"; done
