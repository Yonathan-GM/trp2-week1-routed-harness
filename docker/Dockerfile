# Pi coding agent, pinned, for the TRP2 Week 1 experiments.
# Build:  docker build -t trp2-pi:1.8.0 docker/
# Run:    scripts/pi-shell.sh   (never bake or mount API keys; pass them with -e at run time)
#
# Based on Pi's own plain-Docker recipe (docs/containerization.md in the package).
# Node: Pi 1.8.0 needs >=22.19.0 (package.json "engines").
FROM node:24-bookworm-slim

ARG PI_VERSION=1.8.0

RUN apt-get update \
  && apt-get install -y --no-install-recommends bash ca-certificates git ripgrep jq \
  && rm -rf /var/lib/apt/lists/*

# --ignore-scripts: the package's scripts are build-only. Pinned exact version.
RUN npm install -g --ignore-scripts "@earendil-works/pi-coding-agent@${PI_VERSION}" \
  && pi --version

# Baked, read-only Pi config. The entrypoint copies it into a writable dir on tmpfs.
#  - cacheWarming "off": Pi 1.8.0 defaults to "idle" (docs/settings.md:24), which can make
#    billed refresh calls between runs. Off, so every LLM call is one we asked for.
COPY pi-settings.json /opt/pi/settings.json
# Probe extensions used by the experiments (baked in so that only ./logs is mounted).
COPY extensions/ /opt/pi/extensions/
COPY entrypoint.sh /usr/local/bin/pi-entrypoint
RUN chmod 0755 /usr/local/bin/pi-entrypoint && chmod -R a+rX /opt/pi

ENV PI_CODING_AGENT_DIR=/tmp/pi-agent \
    PI_CODING_AGENT_SESSION_DIR=/logs/sessions \
    PI_SKIP_VERSION_CHECK=1 \
    PI_OFFLINE=1 \
    HOME=/tmp/home

WORKDIR /work
ENTRYPOINT ["pi-entrypoint"]
CMD []
