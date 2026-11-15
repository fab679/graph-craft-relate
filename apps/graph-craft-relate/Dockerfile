# Local relate server image (dev/test). Pinned release, verified checksum.
ARG RELATE_VERSION=1.0.1
FROM debian:stable-slim AS fetch
ARG RELATE_VERSION
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && curl -sSfL -o /tmp/relate "https://github.com/relatedb/relate/releases/download/v${RELATE_VERSION}/relate-linux-amd64" \
  && curl -sSfL "https://github.com/relatedb/relate/releases/download/v${RELATE_VERSION}/SHA256SUMS" | grep "relate-linux-amd64$" > /tmp/sum \
  && cd /tmp && sha256sum -c sum && chmod +x /tmp/relate \
  && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

FROM debian:stable-slim
COPY --from=fetch /tmp/relate /usr/local/bin/relate
COPY seed/seed.cypher /seed/seed.cypher
COPY scripts/serve.sh /serve.sh
VOLUME /data
EXPOSE 7474 7687 7475
ENTRYPOINT ["/serve.sh"]
