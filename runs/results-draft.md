| id | config | status | reward | attempts | working turns | 429 turns | calls | uncached in | cached in | output | list $ | wall s | switches |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | A | completed | 0.0 | 2 | 35 | 24 | 60 | 135207 | 1521248 | 13100 | 0.1476 | 852 | 0 |
| nesquena__hermes-webui-330_interface | B | completed | 0.0 | 1 | 40 | 0 | 40 | 84614 | 1841664 | 34893 | 0.0148 | 626 | 0 |
| nesquena__hermes-webui-330_interface | Best | completed | 0.0 | 1 | 47 | 16 | 63 | 175111 | 2101280 | 20921 | 0.0996 | 787 | 2 |
| pyinfra-dev__pyinfra-1679_interface | A | completed | 0.0 | 1 | 61 | 56 | 117 | 187660 | 1775520 | 14470 | 0.1802 | 1188 | 0 |
| pyinfra-dev__pyinfra-1679_interface | B | completed | 0.0 | 1 | 80 | 0 | 81 | 112764 | 2038080 | 22499 | 0.0153 | 822 | 0 |
| pyinfra-dev__pyinfra-1679_interface | Best | completed | 0.0 | 2 | 51 | 17 | 68 | 131891 | 1343392 | 21222 | 0.0560 | 581 | 2 |
| copier-org__copier-2646 | A | completed | 1.0 | 1 | 80 | 59 | 140 | 245453 | 3195936 | 13340 | 0.2814 | 2008 | 0 |
| copier-org__copier-2646 | B | completed | 0.0 | 1 | 80 | 0 | 82 | 121973 | 2293632 | 23866 | 0.0169 | 1093 | 0 |
| copier-org__copier-2646 | Best | completed | 0.0 | 1 | 80 | 7 | 88 | 178322 | 2920672 | 31659 | 0.0723 | 1031 | 4 |
| olofk__fusesoc-776_interface | A | completed | 1.0 | 1 | 61 | 32 | 93 | 205442 | 1880736 | 15177 | 0.1927 | 1320 | 0 |
| olofk__fusesoc-776_interface | B | completed | 0.0 | 1 | 28 | 0 | 28 | 45971 | 437184 | 9431 | 0.0043 | 746 | 0 |
| olofk__fusesoc-776_interface | Best | completed | 1.0 | 1 | 39 | 11 | 50 | 108161 | 700192 | 12015 | 0.0536 | 865 | 4 |
| sigma67__ytmusicapi-909_interface (oracle fails, G9) | A | completed | 0.0 | 1 | 63 | 49 | 112 | 241637 | 3160864 | 14374 | 0.2794 | 1733 | 0 |
| sigma67__ytmusicapi-909_interface (oracle fails, G9) | B | completed | 0.0 | 1 | 73 | 0 | 73 | 139973 | 3161664 | 23382 | 0.0216 | 513 | 0 |
| sigma67__ytmusicapi-909_interface (oracle fails, G9) | Best | completed | 0.0 | 1 | 80 | 23 | 104 | 215044 | 2620160 | 26037 | 0.1141 | 897 | 4 |

| config | ids | passed/counted | not counted | list $ total | $ per passed (uncached / cached / output) | cache hit | median s/call (answered) | median s/call (incl. failed attempts) | median wall s | switches | 429 turns |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A | all 5 | 2/5 | – | 1.0812 | 0.5406 (0.1523 / 0.3460 / 0.0423) | 0.919 | 5.15 | 3.03 | 1320 | 0 | 220 |
| A | 4 solvable | 2/4 | – | 0.8018 | 0.4009 (0.1161 / 0.2512 / 0.0337) | 0.915 | 5.13 | 3.08 | 1254 | 0 | 171 |
| B | all 5 | 0/5 | – | 0.0729 | – | 0.951 | 2.73 | 2.75 | 746 | 0 | 0 |
| B | 4 solvable | 0/4 | – | 0.0513 | – | 0.948 | 2.56 | 2.57 | 784 | 0 | 0 |
| Best | all 5 | 1/5 | – | 0.3956 | 0.3956 (0.1208 / 0.2013 / 0.0454) | 0.923 | 3.26 | 2.60 | 865 | 16 | 74 |
| Best | 4 solvable | 1/4 | – | 0.2815 | 0.2815 (0.0905 / 0.1385 / 0.0337) | 0.923 | 2.97 | 2.48 | 826 | 12 | 51 |

Appendix: every attempt

| config | id | job | trial | status | reason | reward | working | 429 | wall s |
|---|---|---|---|---|---|---|---|---|---|
| A | copier-org__copier-2646 | A-20261211T162344Z-r1-a1 | copier-org__copier-2646__jroYAdF | completed |  | 1.0 | 80 | 59 | 2008 |
| A | olofk__fusesoc-776_interface | A-20261211T162344Z-r1-a1 | olofk__fusesoc-776_interface__6fB5sCz | completed |  | 1.0 | 61 | 32 | 1320 |
| A | pyinfra-dev__pyinfra-1679_interface | A-20261211T162344Z-r1-a1 | pyinfra-dev__pyinfra-1679_interf__Fhd7bSR | completed |  | 0.0 | 61 | 56 | 1188 |
| A | nesquena__hermes-webui-330_interface | A-20261211T162344Z-r1-a1 | nesquena__hermes-webui-330_inter__FRnG8BL | interrupted | no verifier result (CancelledError) | – | 35 | 16 | 4164 |
| A | sigma67__ytmusicapi-909_interface | A-20261211T162344Z-r2-a1 | sigma67__ytmusicapi-909_interfac__Tw7drBn | completed |  | 0.0 | 63 | 49 | 1733 |
| A | nesquena__hermes-webui-330_interface | A-20261211T191759Z-r1-a1 | nesquena__hermes-webui-330_inter__9AB3UUj | completed |  | 0.0 | 35 | 24 | 852 |
| B | olofk__fusesoc-776_interface | B-20261211T193240Z-r1-a1 | olofk__fusesoc-776_interface__aJYg9gC | completed |  | 0.0 | 28 | 0 | 746 |
| B | copier-org__copier-2646 | B-20261211T193240Z-r1-a1 | copier-org__copier-2646__Zhd76wi | completed |  | 0.0 | 80 | 0 | 1093 |
| B | pyinfra-dev__pyinfra-1679_interface | B-20261211T193240Z-r1-a1 | pyinfra-dev__pyinfra-1679_interf__JGMpfgm | completed |  | 0.0 | 80 | 0 | 822 |
| B | nesquena__hermes-webui-330_interface | B-20261211T193240Z-r1-a1 | nesquena__hermes-webui-330_inter__kxkt2zx | completed |  | 0.0 | 40 | 0 | 626 |
| B | sigma67__ytmusicapi-909_interface | B-20261211T193240Z-r2-a1 | sigma67__ytmusicapi-909_interfac__BHPyHpu | completed |  | 0.0 | 73 | 0 | 513 |
| Best | copier-org__copier-2646 | Best-20261211T203356Z-r1-a1 | copier-org__copier-2646__eiqtS4K | completed |  | 0.0 | 80 | 7 | 1031 |
| Best | olofk__fusesoc-776_interface | Best-20261211T203356Z-r1-a1 | olofk__fusesoc-776_interface__tLBnsvN | completed |  | 1.0 | 39 | 11 | 865 |
| Best | pyinfra-dev__pyinfra-1679_interface | Best-20261211T203356Z-r1-a1 | pyinfra-dev__pyinfra-1679_interf__2TNh3Ep | infra_failed | infra_failed_before_first_model_call:AgentSetupTimeoutError | – | 0 | 0 | 370 |
| Best | nesquena__hermes-webui-330_interface | Best-20261211T203356Z-r1-a1 | nesquena__hermes-webui-330_inter__SvHFDb4 | completed |  | 0.0 | 47 | 16 | 787 |
| Best | sigma67__ytmusicapi-909_interface | Best-20261211T203356Z-r2-a1 | sigma67__ytmusicapi-909_interfac__kKBAQVh | completed |  | 0.0 | 80 | 23 | 897 |
| Best | pyinfra-dev__pyinfra-1679_interface | Best-20261211T203356Z-r3-a2 | pyinfra-dev__pyinfra-1679_interf__5hoUdXE | completed |  | 0.0 | 51 | 17 | 581 |
