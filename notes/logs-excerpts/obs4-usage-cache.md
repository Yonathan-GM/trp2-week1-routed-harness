# Obs 4: usage as Pi records it through OpenRouter (cacheRead reported, cacheWrite always 0)

Excerpted 2026-12-09 from the git-ignored `logs/` folder (Pi 1.8.0 in Docker, 2026-12-08) by a script that keeps event types, models, stop reasons, usage and timestamps, and cuts message text, system prompts and tool schemas. Checked for keys and personal data before committing: none. See `notes/observations.md` for the analysis.

## logs/probe.jsonl (assistant usage, runs R2 and R4)

```jsonl
{"t": "2026-12-08T07:34:16.179Z", "run": "R2", "event": "assistant", "turn": 1, "provider": "openrouter", "model": "recursive/flint-v1.1:free", "stopReason": "toolUse", "usage": {"input": 1354, "output": 25, "cacheRead": 0, "cacheWrite": 0, "reasoning": 0, "totalTokens": 1379, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}, "content_types": ["text", "toolCall"]}
{"t": "2026-12-08T07:34:18.328Z", "run": "R2", "event": "assistant", "turn": 2, "provider": "openrouter", "model": "nvidia/nemotron-3.5-lightning:free", "stopReason": "toolUse", "usage": {"input": 1740, "output": 65, "cacheRead": 0, "cacheWrite": 0, "reasoning": 27, "totalTokens": 1805, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}, "content_types": ["thinking", "toolCall"]}
{"t": "2026-12-08T07:34:19.022Z", "run": "R2", "event": "assistant", "turn": 3, "provider": "openrouter", "model": "nvidia/nemotron-3.5-lightning:free", "stopReason": "stop", "usage": {"input": 1824, "output": 42, "cacheRead": 0, "cacheWrite": 0, "reasoning": 38, "totalTokens": 1866, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}, "content_types": ["thinking", "text"]}
{"t": "2026-12-08T07:34:21.983Z", "run": "R4", "event": "assistant", "turn": 1, "provider": "openrouter", "model": "recursive/flint-v1.1:free", "stopReason": "stop", "usage": {"input": 44, "output": 2, "cacheRead": 1280, "cacheWrite": 0, "reasoning": 0, "totalTokens": 1326, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}, "content_types": ["text"]}
{"t": "2026-12-08T07:34:23.115Z", "run": "R4", "event": "assistant", "turn": 2, "provider": "openrouter", "model": "recursive/flint-v1.1:free", "stopReason": "stop", "usage": {"input": 52, "output": 2, "cacheRead": 1280, "cacheWrite": 0, "reasoning": 0, "totalTokens": 1334, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}, "content_types": ["text"]}
{"t": "2026-12-08T07:34:23.817Z", "run": "R4", "event": "assistant", "turn": 3, "provider": "openrouter", "model": "nvidia/nemotron-3.5-lightning:free", "stopReason": "stop", "usage": {"input": 1684, "output": 34, "cacheRead": 0, "cacheWrite": 0, "reasoning": 31, "totalTokens": 1718, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}, "content_types": ["thinking", "text"]}
```

## logs/runs/R4/session_stats.json

```jsonl
{"sessionId": "01a25493-2a11-706a-bcf9-90db521aad42", "userMessages": 3, "assistantMessages": 3, "toolCalls": 0, "toolResults": 0, "totalMessages": 7, "tokens": {"input": 1780, "output": 38, "cacheRead": 2560, "cacheWrite": 0, "total": 4378}, "cost": 0, "contextUsage": {"tokens": 1718, "contextWindow": 1000000, "percent": 0.17179999999999998}}
```
