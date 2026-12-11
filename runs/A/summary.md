| id | config | status | reward | attempts | working turns | 429 turns | calls | uncached in | cached in | output | list $ | wall s | switches |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | A | completed | 0.0 | 2 | 35 | 24 | 60 | 135207 | 1521248 | 13100 | 0.1476 | 852 | 0 |
| pyinfra-dev__pyinfra-1679_interface | A | completed | 0.0 | 1 | 61 | 56 | 117 | 187660 | 1775520 | 14470 | 0.1802 | 1188 | 0 |
| copier-org__copier-2646 | A | completed | 1.0 | 1 | 80 | 59 | 140 | 245453 | 3195936 | 13340 | 0.2814 | 2008 | 0 |
| olofk__fusesoc-776_interface | A | completed | 1.0 | 1 | 61 | 32 | 93 | 205442 | 1880736 | 15177 | 0.1927 | 1320 | 0 |
| sigma67__ytmusicapi-909_interface (oracle fails, G9) | A | completed | 0.0 | 1 | 63 | 49 | 112 | 241637 | 3160864 | 14374 | 0.2794 | 1733 | 0 |

| config | ids | passed/counted | not counted | list $ total | $ per passed (uncached / cached / output) | cache hit | median s/call | median wall s | switches | 429 turns |
|---|---|---|---|---|---|---|---|---|---|---|
| A | all 5 | 2/5 | – | 1.0812 | 0.5406 (0.1523 / 0.3460 / 0.0423) | 0.919 | 3.03 | 1320 | 0 | 220 |
| A | 4 solvable | 2/4 | – | 0.8018 | 0.4009 (0.1161 / 0.2512 / 0.0337) | 0.915 | 3.08 | 1254 | 0 | 171 |

Appendix: every attempt

| config | id | job | trial | status | reason | reward | working | 429 | wall s |
|---|---|---|---|---|---|---|---|---|---|
| A | copier-org__copier-2646 | A-20261211T162344Z-r1-a1 | copier-org__copier-2646__jroYAdF | completed |  | 1.0 | 80 | 59 | 2008 |
| A | olofk__fusesoc-776_interface | A-20261211T162344Z-r1-a1 | olofk__fusesoc-776_interface__6fB5sCz | completed |  | 1.0 | 61 | 32 | 1320 |
| A | pyinfra-dev__pyinfra-1679_interface | A-20261211T162344Z-r1-a1 | pyinfra-dev__pyinfra-1679_interf__Fhd7bSR | completed |  | 0.0 | 61 | 56 | 1188 |
| A | nesquena__hermes-webui-330_interface | A-20261211T162344Z-r1-a1 | nesquena__hermes-webui-330_inter__FRnG8BL | interrupted | no verifier result (CancelledError) | – | 35 | 16 | 4164 |
| A | sigma67__ytmusicapi-909_interface | A-20261211T162344Z-r2-a1 | sigma67__ytmusicapi-909_interfac__Tw7drBn | completed |  | 0.0 | 63 | 49 | 1733 |
| A | nesquena__hermes-webui-330_interface | A-20261211T191759Z-r1-a1 | nesquena__hermes-webui-330_inter__9AB3UUj | completed |  | 0.0 | 35 | 24 | 852 |
