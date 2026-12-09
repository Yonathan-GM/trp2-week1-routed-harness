# Obs 5: requested `off` clamped to `minimal`, then carried across the switch

Excerpted 2026-12-09 from the git-ignored `logs/` folder (Pi 1.8.0 in Docker, 2026-12-08) by a script that keeps event types, models, stop reasons, usage and timestamps, and cuts message text, system prompts and tool schemas. Checked for keys and personal data before committing: none. See `notes/observations.md` for the analysis.

## logs/probe.jsonl (requests: model and reasoning sent)

```jsonl
{"t": "2026-12-08T07:34:03.842Z", "run": "R2", "event": "request", "n": 1, "turn": 1, "payload_model": "recursive/flint-v1.1:free", "selected_model": "openrouter/recursive/flint-v1.1:free", "n_messages": 2, "reasoning": {"effort": "low"}, "payload_chars": 5846, "assistant_reasoning": []}
{"t": "2026-12-08T07:34:16.204Z", "run": "R2", "event": "model_select", "turn": 1, "from": "openrouter/recursive/flint-v1.1:free", "to": "openrouter/nvidia/nemotron-3.5-lightning:free", "source": "set"}
{"t": "2026-12-08T07:34:16.205Z", "run": "R2", "event": "switch_called", "turn": 1, "target": "nvidia/nemotron-3.5-lightning:free", "ok": true}
{"t": "2026-12-08T07:34:16.210Z", "run": "R2", "event": "request", "n": 2, "turn": 2, "payload_model": "nvidia/nemotron-3.5-lightning:free", "selected_model": "openrouter/nvidia/nemotron-3.5-lightning:free", "n_messages": 4, "reasoning": {"effort": "low"}, "payload_chars": 6165, "assistant_reasoning": [{}]}
{"t": "2026-12-08T07:34:18.346Z", "run": "R2", "event": "request", "n": 3, "turn": 3, "payload_model": "nvidia/nemotron-3.5-lightning:free", "selected_model": "openrouter/nvidia/nemotron-3.5-lightning:free", "n_messages": 6, "reasoning": {"effort": "low"}, "payload_chars": 6664, "assistant_reasoning": [{}, {"reasoning_details": 172}]}
{"t": "2026-12-08T07:34:20.835Z", "run": "R4", "event": "request", "n": 1, "turn": 1, "payload_model": "recursive/flint-v1.1:free", "selected_model": "openrouter/recursive/flint-v1.1:free", "n_messages": 2, "reasoning": {"effort": "minimal"}, "payload_chars": 5730, "assistant_reasoning": []}
{"t": "2026-12-08T07:34:21.998Z", "run": "R4", "event": "request", "n": 2, "turn": 2, "payload_model": "recursive/flint-v1.1:free", "selected_model": "openrouter/recursive/flint-v1.1:free", "n_messages": 4, "reasoning": {"effort": "minimal"}, "payload_chars": 5842, "assistant_reasoning": [{}]}
{"t": "2026-12-08T07:34:23.120Z", "run": "R4", "event": "model_select", "turn": 2, "from": "openrouter/recursive/flint-v1.1:free", "to": "openrouter/nvidia/nemotron-3.5-lightning:free", "source": "set"}
{"t": "2026-12-08T07:34:23.127Z", "run": "R4", "event": "request", "n": 3, "turn": 3, "payload_model": "nvidia/nemotron-3.5-lightning:free", "selected_model": "openrouter/nvidia/nemotron-3.5-lightning:free", "n_messages": 6, "reasoning": {"effort": "minimal"}, "payload_chars": 5962, "assistant_reasoning": [{}, {}]}
```

## logs/sessions/2026-12-08T07-34-03-461Z*.jsonl (R2 thinking level and model changes)

```jsonl
{"type": "model_change", "id": "e6626877", "parentId": null, "timestamp": "2026-12-08T07:34:03.786Z", "provider": "openrouter", "modelId": "recursive/flint-v1.1:free"}
{"type": "thinking_level_change", "id": "96e9a203", "parentId": "e6626877", "timestamp": "2026-12-08T07:34:03.786Z", "thinkingLevel": "low"}
{"type": "model_change", "id": "d08208fd", "parentId": "e3f5258e", "timestamp": "2026-12-08T07:34:16.204Z", "provider": "openrouter", "modelId": "nvidia/nemotron-3.5-lightning:free"}
```

## logs/sessions/2026-12-08T07-34-20-436Z*.jsonl (R4 thinking level and model changes)

```jsonl
{"type": "model_change", "id": "3d24725c", "parentId": null, "timestamp": "2026-12-08T07:34:20.777Z", "provider": "openrouter", "modelId": "recursive/flint-v1.1:free"}
{"type": "thinking_level_change", "id": "57bbd6b7", "parentId": "3d24725c", "timestamp": "2026-12-08T07:34:20.777Z", "thinkingLevel": "minimal"}
{"type": "model_change", "id": "5193af64", "parentId": "e4c4499a", "timestamp": "2026-12-08T07:34:23.120Z", "provider": "openrouter", "modelId": "nvidia/nemotron-3.5-lightning:free"}
```

## logs/probe.jsonl (assistant reasoning tokens, R2 and R4)

```jsonl
{"t": "2026-12-08T07:34:16.179Z", "run": "R2", "turn": 1, "model": "recursive/flint-v1.1:free", "usage": {"input": 1354, "output": 25, "cacheRead": 0, "cacheWrite": 0, "reasoning": 0, "totalTokens": 1379, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}}
{"t": "2026-12-08T07:34:18.328Z", "run": "R2", "turn": 2, "model": "nvidia/nemotron-3.5-lightning:free", "usage": {"input": 1740, "output": 65, "cacheRead": 0, "cacheWrite": 0, "reasoning": 27, "totalTokens": 1805, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}}
{"t": "2026-12-08T07:34:19.022Z", "run": "R2", "turn": 3, "model": "nvidia/nemotron-3.5-lightning:free", "usage": {"input": 1824, "output": 42, "cacheRead": 0, "cacheWrite": 0, "reasoning": 38, "totalTokens": 1866, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}}
{"t": "2026-12-08T07:34:21.983Z", "run": "R4", "turn": 1, "model": "recursive/flint-v1.1:free", "usage": {"input": 44, "output": 2, "cacheRead": 1280, "cacheWrite": 0, "reasoning": 0, "totalTokens": 1326, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}}
{"t": "2026-12-08T07:34:23.115Z", "run": "R4", "turn": 2, "model": "recursive/flint-v1.1:free", "usage": {"input": 52, "output": 2, "cacheRead": 1280, "cacheWrite": 0, "reasoning": 0, "totalTokens": 1334, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}}
{"t": "2026-12-08T07:34:23.817Z", "run": "R4", "turn": 3, "model": "nvidia/nemotron-3.5-lightning:free", "usage": {"input": 1684, "output": 34, "cacheRead": 0, "cacheWrite": 0, "reasoning": 31, "totalTokens": 1718, "cost": {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0, "total": 0, "totalFromProvider": true}}}
```
