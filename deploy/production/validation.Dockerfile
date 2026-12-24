# Validation/rehearsal tooling, never installed in the service images.
FROM node@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6
RUN apt-get update && apt-get install -y --no-install-recommends \
    nftables=1.1.3-1 systemd=257.13-1~deb13u1 iproute2=6.15.0-1 openssl=3.5.10-1~deb13u1 \
    zlib1g=1:1.3.dfsg+really1.3.1-1+deb13u1 libc6=2.41-12+deb13u6 libc-bin=2.41-12+deb13u6 \
    && rm -rf /var/lib/apt/lists/*
