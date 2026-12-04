FROM node:26-alpine
# ffmpeg turns Gemini TTS PCM into mp3 (recap page) and ogg/opus (WhatsApp voice note).
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
# Run as the image's unprivileged user; it only needs to write Next's cache.
RUN chown -R node:node /app/.next
USER node
EXPOSE 8080
# server.ts = Next.js + the /live WebSocket relay; Node 26 runs TypeScript directly.
CMD ["node", "server.ts"]
