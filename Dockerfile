FROM node:20-bookworm-slim

# Build tools required to compile better-sqlite3's native binding
RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 make g++ && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY . .

ENV NODE_ENV=production
ENV DB_PATH=/data/prestige.db

# Railway injects PORT automatically; this default is only for local/other hosts
ENV PORT=8080
EXPOSE 8080

VOLUME ["/data"]

CMD ["node", "server.js"]
