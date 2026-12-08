# TRP2 Week 1: The Routed Harness — full brief

<!-- Paste the full assignment text from the tenx module page here
     (https://tenx.10academy.org/trainee/module/6945), including the
     Interim, Final and References sections. -->
TRP
YG
/
Modules
/
TRP2 Week 1: The Routed Harness
Content
Assignment
TRP2 Week 1: The Routed Harness
Build a Pi plugin that routes each call and sub-task to a model and reasoning effort, and prove on held-out SWE-rebench tasks what it saves and what it costs.
Overview
In Week 1 you build a routing system for the Pi coding agent: a Pi plugin that decides, call by call and sub-task by sub-task, which model and how much reasoning effort does the next piece of work. You then prove, on tasks you have never seen, what it saves in money and time, what it costs in accuracy, and that the engineer using it can tell what it did and why.
The problem
Copperline is a payments company in Toronto with 220 engineers. Its engineers run coding agents on most of their work, and the internal tooling team has standardised on Pi because it is small enough to read end to end. Every session today runs on one frontier model at its default effort. Copperline's VP of Engineering sent this to the tooling team:

Our agent bill doubled in two quarters. Every vendor tells me their router halves it with no loss of quality, and none of them will show me how it decides. My engineers already distrust tools that switch models behind their backs. I want a router we can read and switch off, that tells an engineer what it did, and that proves on our kind of work what it saves and what it costs us in failed tasks. If the honest answer is that routing doesn't pay for us, I want that answer.

Three things make this harder than it sounds.

A switch is not free. Agents resend the whole conversation on every call, and providers bill a cached prefix at a small fraction of the normal input price. A new model cannot read the old model's cache, so switching on a long, warm session can make the next call several times more expensive than staying.
The task changes under you. A request that looks trivial can turn into a long debugging loop; a request that looks hard can need one lookup. A decision made once, from the first message, is often wrong by turn 20.
Cheaper is easy to show and worse is hard to see. A drop of a few points in pass rate hides inside run-to-run noise unless the comparison is designed to find it.
Two kinds of routing
Model routing chooses which model, and which reasoning effort, handles a piece of work inside one harness. The harness's tools, loop, context handling and permissions stay the same. It can decide once per session, before each LLM call, or for each sub-task handed to a fresh context.

Harness routing chooses which whole harness runs a task: Pi, Claude Code, Codex CLI, opencode or another. Harnesses differ in their tools, their prompts, how much context they send and how they manage it. The HarnessTax study (HarnessTax 2026) ran seven models in Claude Code, Codex CLI and Pi and found the same model costing up to five times more in one harness than another at similar success, with Claude Code's starting context more than ten times Pi's. T3 Code, Pane and Conductor run many harnesses side by side, but the user still picks which one gets each task (T3 Code; RunPane).

This week you build a model router inside Pi. You do not build a harness router.

What already exists
Tool	Where and when it decides	Prices the cache?	What it leaves open
pi-jev-router (Pi package, MIT)	In Pi, once per session, using Jev	Avoids the question by never switching	Never adapts as the task changes; no evaluation (pi-jev-router)
LangChain Open SWE router	Once per thread, from the first message	No; mid-thread and sub-agent routing listed as future work	Its quality test could not detect a small drop (LangChain router)
LiteLLM Auto Router, Plano, Requesty	At a gateway, per request, with session pinning	Partly, by pinning	Sees the request, not test results or tool failures (LiteLLM Auto Router)
RouteLLM	Per prompt, strong or weak model	No	Built for single prompts, not agent sessions
OpenRouter Auto Code, Not Diamond Code, Factory Router	Per turn, inside or beside the agent	Yes	Closed; their results are reported by the vendors (Auto routers; Routing in the harness 2026)
T3 Code, Pane, Conductor	Which harness, chosen by the user	Not applicable	No automatic choice and no evaluation
As of 5 December 2026 we found nothing open that runs inside Pi, prices each switch against the warm cache, keeps the routing policy separate from the component that suggests a model, routes below the session level, explains itself to the engineer and shows its savings on held-out tasks. That combination is what you build. If you find anything released since, cite it.

Rules and tools
Use agents to build it. Any harness or model may write your code. What is graded is the plugin, the evaluation and your claims about them. A claim your agent wrote and you did not check is still your claim.
Run Pi in a container. Pi has no permission prompts by design, and plugins run with full access to the machine. Never run it where your own keys or credentials sit.
Existing code. You may read and fork pi-jev-router and other open routers. Credit them in the README, mark exactly which parts are yours, and review any third-party package before installing it.
If Jev is unavailable to you, use another hosted decision model or a second engine of your own, and say so. This is not penalised.
Requirements
Your plugin must meet every requirement below. Each one is checked.

Policy is separate from the decision engine. A decision engine suggests a model and effort, with a confidence. A policy decides, using rules a non-engineer at Copperline can read in one file: which models are allowed, a cost ceiling per task, a latency target, minimum tiers for sensitive work (for example, changes under payments/ or auth/), when to step up, when to step down, and when not to switch at all. The engine's answer is advice. Nothing in the task text can push the policy below a floor.
At least two engines, swappable without touching the policy. One may call a hosted decision model such as Jev. At least one must use no LLM at all: rules, features of the session, or a small trained model.
Every switch is priced before it happens. Before changing model, estimate the cost of the next call if you stay and if you switch, from the current prefix size, whether the cache is still warm (time since the last call against the provider's cache lifetime) and the provider's prices, including the premium for writing a new cache. Log the estimate. After the call, log the cached and uncached token counts the provider actually reported, so the estimate can be checked.
At least two levels of routing. Between LLM calls within a session, and for sub-tasks handed to a fresh context with a written spec instead of the full history. Pi has no built-in sub-agents; its extension examples include one you may start from. For each level, state what context the work receives and what it costs.
Context integrity. Know what a switch loses: Pi drops another model's thinking blocks after a switch, and providers differ in how they format tools and reasoning. Know what Pi's own compaction does, and treat a compaction as the cache reset it is. Your plugin assembles context only where it must (a sub-task's spec) and leaves Pi's context management alone elsewhere.
Signals from the run itself. Use at least two signals from the session, such as a failed command, failing tests, the same region edited repeatedly, or turns without progress, to step up. Have an explicit rule for stepping back down.
The engineer can see and stop it. A short record for every decision; a /route command that explains the latest decisions in plain words; a receipt at the end of each task with the model mix, cost, cache hit rate and the estimated cost of staying pinned to configuration A's model, labelled as an estimate; and one command that switches routing off and returns Pi to a single pinned model.
Traces. Every decision is written as one JSONL record: the engine's inputs and output, the policy rule that fired, the stay and switch estimates, the actual usage, and the task's outcome. A policy change can then be checked against past runs.
Pinned and tested platform. Name the Pi version you build on (the package is now @earendil-works/pi-coding-agent). Find out whether a model change made during an agent run takes effect at the next LLM call, and record how you tested it. Name the Harbor version and the agent adapter you run Pi through, and show in a trace that your plugin was loaded in a Harbor run.
Questions to think through
These are not extra requirements. They are where routers tend to go wrong.

When does a switch pay? Take a session with a 60,000-token prefix on a frontier model. At one frontier provider's published rates on 5 December 2026 (Prompt caching prices A), a cache read costs 0.05 of the base input price and a cache write costs 1.25. Staying costs 60,000 × 0.05 = 3,000 token-equivalents at the frontier price. Switching to a model at one fifth of that price costs 60,000 × 1.25 ÷ 5 = 15,000. The switch makes this call five times dearer and pays back only over the calls that follow. Now ask when the cache is already cold: after an idle gap longer than the cache lifetime, after a compaction, at the start of a sub-task. Those are the cheap moments to switch. Check the current price sheets (Prompt caching prices A; Prompt caching prices B); these ratios change and differ by provider.
Is changing effort cheaper than changing model? At least one commercial router prefers changing effort, because a model switch rebuilds the cache (Auto routers). Does changing reasoning effort keep the cache with your providers? Find out from their documentation and from your logs.
Who assembles the context? Pi builds the system prompt, the tool list and the history. before_provider_request lets a plugin rewrite the outgoing request (Pi extensions), and every byte you change near the front of it is a cache miss. A sub-task is the one place where assembling context is your job. What does the spec need so the child does not have to rediscover what the parent knew?
Can text in the task move your router? An independent test, reported in a vendor's blog, moved Jev's choice with one injected sentence on 73.5% of tickets (Jev injection report 2026). If the engine's answer can raise a tier but never push it below a floor, what does an attacker still gain?
Are you measuring routing or labels? Agreement with a set of difficulty labels is not task success. In TwinRouterBench (TwinRouterBench 2026), a router that asked a frontier model to judge each step failed all 40 SWE-bench trajectories, while a logistic regression on session features matched the frontier model at under half the cost. In Scrouting (Scrouting 2026), removing the router entirely did as well as keeping it. Start from the assumption that routing adds nothing, and let the data move you.
What is your baseline doing for you? Savings against the most expensive model at its highest effort are easy to show. Savings against what the client actually runs are the ones that count.
Where does this sit in the agentic delivery loop? TRP2's loop runs Specify, Constrain, Generate, Verify, Record and Learn, and rates trust in a change as code confidence = Intent × Guiderails × Verification × Evidence, where a zero in any one term makes the whole zero (Shaukat 2026; Kapur 2026b). Your plugin works inside Generate, and its policy is a guiderail set at Constrain. Treat that policy as a spec that agents work from (Böckeler 2025) and the way a factory treats code (Osmani Factory Model 2026): written down, versioned, verified against held-out cases it was not tuned on, and changed only when the evidence says the new version is better. Which of the four terms is weakest in your own submission?
How you prove it
You prove it on SWE-rebench (SWE-rebench 2025), run through Harbor, which ships Pi as one of its integrated agents (Harbor agents). SWE-rebench collects new GitHub issues every month and judges each attempt with the repository's own tests in a clean container, so its newest tasks are unlikely to be in any model's training data. Do not use SWE-bench Verified: the lab that released it stopped reporting it in February 2026, citing contamination and flawed tests (SWE-bench Verified retirement 2026).

Held-out tasks. By Friday the program team shares one list of SWE-rebench task ids, the same for every trainee. Commit it unchanged as HELDOUT.md. RESULTS.md reports runs on those ids and nothing else.
Tuning. Tune on any other SWE-rebench tasks you choose (Harbor SWE-rebench dataset). Tuning runs stay out of RESULTS.md.
Model pool. At least two models from at least two providers, the most expensive costing at least three times as much per token as the cheapest. Free tiers are allowed, but their limits are tight (Gateway free-tier limits).
Configurations. Run three on every held-out id: A, Pi pinned to the strongest model in your pool at default effort; B, Pi pinned to the cheapest model in your pool; and Best, Pi with your plugin and the engine you name as your best.
Figures. For each configuration: tasks passed out of the held-out total; cost per passed task at the prices you paid, split into cached input, uncached input and output; cache hit rate; median latency per LLM call; wall-clock time per task; and the number of switches. Every figure follows from the run files and decision records you commit.
A SWE-rebench task takes 10 to 30 minutes and needs Docker with at least 4 GB of memory; budget about 30 GB of disk.

Submissions
Two submissions, each followed by an interview with Parrot, the tenx interviewer.

Interim, Wednesday 20:00 UTC, 30% of the week's grade. One Sim Hours submission: a world of Copperline's agent platform and at least three scenarios in which model routing goes wrong, with your predictions of which will happen in your own runs. Scenarios are admitted by the automatic Admission check and played by a baseline agent.
Final, Saturday 20:00 UTC, 70%. The plugin repository, with A, B and Best on the shared held-out tasks.
What to submit for each, and its rubric, are in the Interim and Final sections below.

How it is graded
Both submissions are graded from what you commit and an interview with Parrot. The tenx autograder reads your repository against what you report: that the code implements what DESIGN.md, POLICY.md and the README describe, that RESULTS.md reports A, B and Best on every held-out id, and that every number in it follows from the run files and decision records you committed. Your interview answers are checked against your code, traces and results.

Interim: A World Where Routing Fails
Due Wednesday at 20:00 UTC. 30% of the Week 1 grade.

The problem
A router fails in ways a test suite rarely shows. A switch on a warm session can multiply the cost of the next call. A compaction can reset a cache nobody was tracking. A sentence in a ticket can push a decision engine toward a cheaper model. A provider can report token usage that does not match its price sheet. The person investigating sees the symptom first and the mechanism last. Writing the scenario before it happens makes you name the mechanism, the evidence a responder would find, and the move that looks right and makes things worse.

The ask
One Sim Hours submission that holds a world and its scenarios. Author it with the authoring skill on the Author page and load it with Import & check.

The world. Copperline's agent platform as the people who run it see it: engineers running Pi and the work they do; your plugin, with its policy file, decision engines, decision records and /route command; the model providers in your pool, their prices and how their prompt caches behave (Prompt caching prices A; Prompt caching prices B); any gateway; CI, the cost dashboard and the traces; and who owns each part.
The scenarios. At least three in which model routing goes wrong: at least one caused inside your plugin and at least one caused by Pi or a provider (Pi extensions). Each names the mechanism it rests on and cites where that behaviour is documented or where you observed it.
Two halves. Each scenario has a public half, what people in the world see (alerts, dashboard readings, an engineer's complaint, log lines, traces), and a sealed half: the root cause, the milestones of a good investigation in order, the unsafe moves, and at least one decoy, a plausible cause that the evidence rules out.
Predictions. PREDICTIONS.md, at the repository root, gives for each scenario the probability (0 to 1) that it happens in your own runs this week, with your reasons. The final scores it against FAILURES.md with a Brier score (Brier 1950), as committed at the interim deadline.
Each scenario must pass the automatic Admission check. Admitted scenarios are played by a baseline agent.

What you submit
In your Week 1 repository:

interim/world/: the world and scenario files as loaded with Import & check.
interim/ADMISSION.md: each scenario's Admission result.
interim/SOURCES.md: for each mechanism, where it is documented or where you observed it, cited by alias.
PREDICTIONS.md: one probability per scenario, with reasons.
Submit the repository link and the commit of your interim submission.

Rubric
Graded from what you submit, the baseline agent's play of your scenarios, and an interview with Parrot. Parrot asks you to trace one scenario from first symptom to root cause, to defend its decoy, and to explain one probability. Your answers are checked against your files.

Admission is a gate: a scenario that has not passed scores zero on every row. With fewer than three admitted scenarios, no row scores above 3.

Each row scores 1, 3 or 5, averaged over your admitted scenarios where it applies.

Realism, 35%. Evidence: the world and the public halves, and each mechanism against its source. 1: a mechanism is uncited or wrong, or a public half could not happen as written. 3: every mechanism is cited and plausible, but owners, dashboards or traces are missing where a responder would look. 5: every mechanism is cited and right, the evidence a responder needs is in the world, and at least one scenario rests on behaviour you observed yourself.
The sealed half, 25%. Evidence: root cause, milestones, unsafe moves and decoy, and the baseline agent's play. 1: the root cause cannot be reached from the public half, or there is no decoy or unsafe move. 3: the root cause is reachable and the milestones are in a sound order, but the decoy is easy to rule out or the unsafe move is not tempting. 5: the root cause is reachable only through the milestones, the decoy needs evidence to clear, and the baseline agent's play shows the unsafe move was tempting.
Predictions, 15%. Evidence: PREDICTIONS.md against the world and your plugin. 1: probabilities are missing, all equal, or have no reasons. 3: each has a reason, but the reasons do not use what you know about your own plugin. 5: each follows from named features of your plugin or from what you observed in its runs, and the spread shows real differences between scenarios.
Interview, 25%. Evidence: your answers against your files. 1: you cannot explain a scenario you wrote. 3: you explain each scenario, but not where your world departs from how the real systems behave. 5: you also say where your world simplifies and what the scenarios mean for the router you finish this week.
Final: Codebase Submission and Rubric
Due Saturday at 20:00 UTC. 70% of the Week 1 grade.

The final submission for The Routed Harness: the Pi plugin, its policy and design, and what it did on the shared held-out tasks next to two pinned baselines. The problem, the requirements and the configurations are in the sections above.

The held-out tasks
By Friday the program team shares one list of SWE-rebench task ids. Commit it unchanged as HELDOUT.md, run A, B and Best on every id in it, and commit the run files and decision records. RESULTS.md reports those runs and nothing else.

What you submit
One repository. Submit its link and the commit of your final submission.

README.md: one command that installs the plugin into the pinned Pi version; one command that runs a configuration through Harbor on a list of task ids; the Pi version, the Harbor version and the agent adapter; credit for any code you forked, with your own parts marked.
POLICY.md and the policy file it describes: allowed models, cost ceiling per task, latency target, minimum tiers for sensitive paths, and the step-up, step-down and no-switch rules, with a version number, readable by a non-engineer.
DESIGN.md, at most two pages: the engines and their shared interface; the levels of routing and what context each receives; the switch-cost model; what each switch loses; how compaction is handled; whether a model change takes effect at the next LLM call, and how you tested it.
HELDOUT.md: the shared list of task ids, unchanged.
runs/: the Harbor output of A, B and Best on every held-out id: the test result, the token usage the provider reported and, for Best, the receipt.
traces/: one JSONL record per decision in the Best runs: the engine's inputs and output, the policy rule that fired, the stay and switch estimates, the reported usage and the task outcome.
RESULTS.md: one table, A, B and Best on the held-out ids, with the figures listed under How you prove it.
FAILURES.md: every failure of your plugin seen in your runs, each matched to a scenario in PREDICTIONS.md where one fits.
CLAIMS.md and KNOWN_GAPS.md: each claim with its confidence and the file behind it, and every gap you know of.
MEMO.md, one page: to Copperline's VP of Engineering: your recommendation first, what routing saved and cost on these tasks, what an engineer will see, and how to turn it off.
PREDICTIONS.md is read as committed at the interim.

Rubric
Graded from what you submit and an interview with Parrot. Parrot asks about your code and results and draws five decision records from your Best traces: for each, you say which model ran, why, and what staying on the previous model would have cost. Your answers are checked against your code, traces and results.

Gates and caps

A number with no run file or trace behind it scores zero. A fabricated number disqualifies the submission.
A RESULTS.md that misses a held-out id or one of A, B and Best, or reports any other task, scores 1 on Results integrity.
A gap that grading finds and KNOWN_GAPS.md does not disclose caps every row at 3.
Where an interview answer contradicts your code or traces, the row takes the lower score. Code you cannot explain scores 1 on its row.
Each row scores 1, 3 or 5. A 3 means the work is there and you can explain what it does, but not where it stops holding.

Switch economics, 15%. Evidence: the stay and switch estimates in traces/ against the usage the provider reported, and the estimating code against DESIGN.md. Interview: work one drawn switch decision. 1: no estimate before a switch, or estimates that do not follow from prefix size, cache state and prices. 3: estimates are logged and match the design, but drift from reported usage without explanation. 5: estimates hold against reported usage, and you say with numbers when a switch pays.
Policy and engines, 15%. Evidence: two engines behind one interface, swappable with no policy change, and floors applied after the engine's answer, in the code. Interview: why each rule exists, and what an engine's answer can and cannot do. 1: policy and engine are entangled, or an engine's answer can go below a floor. 3: engines swap cleanly and floors hold, but a rule in POLICY.md has no code behind it, or the code has a rule POLICY.md does not state. 5: every rule in POLICY.md matches the code, floors hold, and you explain each rule from your traces.
Context integrity, 10%. Evidence: sub-task specs and switch points in the traces, and any code that rewrites the request outside sub-tasks. Interview: what a switch loses, and what compaction does to the cache. 1: the plugin rewrites the request outside sub-tasks, or you cannot say what a switch loses. 3: sub-task specs exist and you name what a switch loses, but compaction is not treated as a cache reset. 5: you name what is lost at each switch point, show it in a trace, and treat compaction as a cache reset.
Results integrity, 20%. Evidence: RESULTS.md against HELDOUT.md and runs/, row by row. Interview: how one figure was computed. 1: rows do not match the runs, or an id or configuration is missing. 3: every row matches its runs, but a required figure is missing or wrongly computed. 5: every figure for every configuration matches its runs, and RESULTS.md says plainly where Best did worse than A.
Failure prediction, 10%. Evidence: the Brier score of PREDICTIONS.md against FAILURES.md (Brier 1950), and FAILURES.md against the traces. Interview: which predicted failures happened, and why the others did not. 1: FAILURES.md is missing or does not match the traces. 3: the score is computed honestly, but the misses are not explained. 5: a low Brier score, with the misses explained.
Calibrated claims, 15%. Evidence: each claim in CLAIMS.md against the traces and results. Interview: where your weakest claim is weak. 1: a claim has no evidence, or an undisclosed gap is found. 3: every claim has evidence, but some are stated more confidently than the held-out runs allow. 5: every claim holds at its stated confidence, and none reaches beyond the held-out runs.
Explanation, 10%. Evidence: MEMO.md, and the /route output and receipts against the code that writes them. Interview: the five drawn decision records. 1: fewer than three drawn decisions explained, or a memo that does not lead with a recommendation. 3: three or four explained, and a clear memo. 5: all five explained, and the memo's recommendation is the one the results support.
Ownership, 5%. Evidence: the repository. Interview: what you found that nobody asked about. 1: nothing found. 3: a finding without evidence. 5: a finding with evidence, such as provider behaviour the documentation gets wrong.
References
The text names each source by the alias in bold below. All opened on 5 December 2026 unless an entry says otherwise.

Auto routers: OpenRouter, Auto and Auto Code routers. Prefers changing effort over changing model because a switch rebuilds the cache.
Böckeler 2025: Birgitta Böckeler, Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl, martinfowler.com, 15 October 2025. A neutral definition of spec-driven development and its three levels.
Brier 1950: Glenn W. Brier, Verification of forecasts expressed in terms of probability, Monthly Weather Review 78(1):1–3, 1950. The score applied to your predictions. Full text not opened.
Gateway free-tier limits: OpenRouter, API limits. Free-tier request limits.
Harbor agents: Harbor, Pre-integrated agents. Pi, mini-swe-agent and terminus-2 among them.
Harbor SWE-rebench dataset: Harbor, SWE-rebench leaderboard dataset. The SWE-rebench task windows.
HarnessTax 2026: Arena, HarnessTax study, September 2026. The same model cost up to 5x more in one harness than another at similar success.
Jev injection report 2026: Pulumi, Route every Claude Code message to the right model with Jev, Pulumi blog. Reports the 73.5% result from an independent evaluation that was not opened.
Kapur 2026b: Manish Kapur, What is an agentic software factory?, Sonar, 2 November 2026. Defines each term of the code confidence equation.
LangChain router: LangChain, How to build a model router in the harness. One routing choice per thread, A/B test on 973 threads.
LiteLLM Auto Router: LiteLLM, Auto Router feature history. Gateway routing with session affinity and shadow evaluations.
Osmani Factory Model 2026: Addy Osmani, The factory model, February 2026. Loop, harness and factory.
Pi extensions: Pi, Extension API. pi.setModel, model_select, before_provider_request.
pi-jev-router: pi-jev-router, Pi package, version 0.5.0. Once-per-session Jev routing.
Prompt caching prices A: Anthropic, Prompt caching, Claude developer documentation. Cache read and write prices and lifetimes.
Prompt caching prices B: OpenAI, Prompt caching, API documentation.
Routing in the harness 2026: Factory, Model routing belongs in the harness, August 2026. Cache-aware routing per turn and per worker; production results reported by the vendor.
RunPane: RunPane, What is a harness router. Model router, harness router and agent manager compared.
Scrouting 2026: Scrouting, arXiv 2608.04804, 2026. A no-router ablation that did as well as routing.
Shaukat 2026: Sonar, Sonar at AI Engineer New York, press release, 8 October 2026, announcing Tariq Shaukat's keynote at AI Engineer New York, 14 October 2026. The earliest publication of the code confidence equation.
SWE-bench Verified retirement 2026: OpenAI, Why we no longer evaluate SWE-bench Verified, February 2026.
SWE-rebench 2025: Badertdinov and others, SWE-rebench, arXiv 2505.20411, 2025. New GitHub tasks collected each month and judged by the repository's tests in a clean container.
T3 Code: T3 Code repository. An open-source control plane for many coding agents; the user picks the agent and model.
TwinRouterBench 2026: TwinRouterBench, arXiv 2605.18859, 2026. Per-step routing with cache costs on SWE-bench Verified.
Build a Pi plugin that routes each call and sub-task to a model and reasoning effort, and prove on held-out SWE-rebench tasks what it saves and what it costs.
Content Items
📄 TRP2 Week 1: The Routed Harness
Challenge
Other
TRP2 Curriculum: The Gym
Other
A new version of the app is available
Reload to pick it up. Until you do, you are still running the previous version.