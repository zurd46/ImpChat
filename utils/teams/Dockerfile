# IMP-Chat Teams bridge: no npm dependencies, only Node's standard library.
FROM docker.io/library/node:24.24.0-alpine
WORKDIR /app
COPY --chown=root:root utils/teams/bridge.mjs utils/teams/server.mjs ./
USER node
ENV NODE_ENV=production PORT=3978
EXPOSE 3978
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3978/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server.mjs"]
