# IMP-Chat "Bot computer": the agents' browser on a virtual screen you can watch and take over.
# Base: the Playwright MCP server (Ubuntu 24.04, Chromium) pinned by digest. Added: a virtual
# display (Xvfb), a small window manager, a VNC server bound to the container's loopback and
# noVNC, which shows the screen in a web browser.
FROM mcr.microsoft.com/playwright/mcp:v0.0.87@sha256:8a4f6a1eb1b226eaab3f1f6bf7023e1bd9c3c8325fdad0637c73aeb6070a5605

USER root
# hadolint ignore=DL3008
RUN apt-get update \
  && apt-get install -y --no-install-recommends xvfb x11-utils fluxbox x11vnc novnc websockify \
  && rm -rf /var/lib/apt/lists/* \
  && ln -sf /usr/share/novnc/vnc.html /usr/share/novnc/index.html

COPY --chmod=0755 utils/docker/computer/start.sh /usr/local/bin/impchat-computer
USER node
ENV DISPLAY=:99 SCREEN=1280x800x24

EXPOSE 8931 6080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["/bin/sh", "-c", "xdpyinfo -display \"$DISPLAY\" >/dev/null 2>&1 && node -e \"fetch('http://127.0.0.1:8931/mcp').then(()=>process.exit(0),()=>process.exit(1))\""]
ENTRYPOINT ["/usr/bin/tini", "-g", "--", "/usr/local/bin/impchat-computer"]
