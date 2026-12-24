FROM node:22-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
      git tmux xvfb xauth procps ca-certificates curl jq \
      fonts-noto-cjk fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*

RUN npm install -g @anthropic-ai/claude-code

RUN useradd -m verifier && mkdir /work && chown verifier /work
WORKDIR /work
ENV LANG=ko_KR.UTF-8

COPY --chown=verifier package.json package-lock.json /work/
USER verifier
RUN git config --global --add safe.directory /work && git config --global user.name verifier && git config --global user.email verifier@localhost
RUN npm ci
USER root
RUN npx playwright-core install-deps webkit chromium && rm -rf /var/lib/apt/lists/*
USER verifier
RUN npx playwright-core install webkit chromium

COPY --chown=verifier . /work
