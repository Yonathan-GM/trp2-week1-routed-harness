| id | config | status | reward | attempts | working turns | 429 turns | calls | uncached in | cached in | output | list $ | wall s | switches |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | Best | completed | 0.0 | 1 | 47 | 16 | 63 | 175111 | 2101280 | 20921 | 0.0996 | 787 | 2 |
| pyinfra-dev__pyinfra-1679_interface | Best | completed | 0.0 | 2 | 51 | 17 | 68 | 131891 | 1343392 | 21222 | 0.0560 | 581 | 2 |
| copier-org__copier-2646 | Best | completed | 0.0 | 1 | 80 | 7 | 88 | 178322 | 2920672 | 31659 | 0.0723 | 1031 | 4 |
| olofk__fusesoc-776_interface | Best | completed | 1.0 | 1 | 39 | 11 | 50 | 108161 | 700192 | 12015 | 0.0536 | 865 | 4 |
| sigma67__ytmusicapi-909_interface (oracle fails, G9) | Best | completed | 0.0 | 1 | 80 | 23 | 104 | 215044 | 2620160 | 26037 | 0.1141 | 897 | 4 |

| config | ids | passed/counted | not counted | list $ total | $ per passed (uncached / cached / output) | cache hit | median s/call | median wall s | switches | 429 turns |
|---|---|---|---|---|---|---|---|---|---|---|
| Best | all 5 | 1/5 | – | 0.3956 | 0.3956 (0.1208 / 0.2013 / 0.0454) | 0.923 | 2.60 | 865 | 16 | 74 |
| Best | 4 solvable | 1/4 | – | 0.2815 | 0.2815 (0.0905 / 0.1385 / 0.0337) | 0.923 | 2.48 | 826 | 12 | 51 |

Appendix: every attempt

| config | id | job | trial | status | reason | reward | working | 429 | wall s |
|---|---|---|---|---|---|---|---|---|---|
| Best | copier-org__copier-2646 | Best-20261211T203356Z-r1-a1 | copier-org__copier-2646__eiqtS4K | completed |  | 0.0 | 80 | 7 | 1031 |
| Best | olofk__fusesoc-776_interface | Best-20261211T203356Z-r1-a1 | olofk__fusesoc-776_interface__tLBnsvN | completed |  | 1.0 | 39 | 11 | 865 |
| Best | pyinfra-dev__pyinfra-1679_interface | Best-20261211T203356Z-r1-a1 | pyinfra-dev__pyinfra-1679_interf__2TNh3Ep | infra_failed | infra_failed_before_first_model_call:AgentSetupTimeoutError | – | 0 | 0 | 370 |
| Best | nesquena__hermes-webui-330_interface | Best-20261211T203356Z-r1-a1 | nesquena__hermes-webui-330_inter__SvHFDb4 | completed |  | 0.0 | 47 | 16 | 787 |
| Best | sigma67__ytmusicapi-909_interface | Best-20261211T203356Z-r2-a1 | sigma67__ytmusicapi-909_interfac__kKBAQVh | completed |  | 0.0 | 80 | 23 | 897 |
| Best | pyinfra-dev__pyinfra-1679_interface | Best-20261211T203356Z-r3-a2 | pyinfra-dev__pyinfra-1679_interf__5hoUdXE | completed |  | 0.0 | 51 | 17 | 581 |
