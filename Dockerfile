FROM node:26-alpine
# ffmpeg turns Gemini TTS PCM into the recap page's mp3 voice note.
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The patient page opens its voice WebSocket here, so it also works behind the haal-live.vercel.app proxy (Vercel can't carry WebSockets).
ARG NEXT_PUBLIC_LIVE_HOST=haal-414957547511.asia-south1.run.app
RUN npm run build
ENV NODE_ENV=production
# Run as the image's unprivileged user; it only needs to write Next's cache.
RUN chown -R node:node /app/.next
USER node
EXPOSE 8080
# server.ts = Next.js + the /live WebSocket relay; Node 26 runs TypeScript directly.
CMD ["node", "server.ts"]
