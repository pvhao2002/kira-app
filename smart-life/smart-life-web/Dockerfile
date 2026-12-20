# Next.js standalone (output: 'standalone'). Build needs network once for next/font (self-hosted afterwards).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# headers() (the CSP img-src) is evaluated at build: the media origin must be known here.
ARG SL_MEDIA_ORIGIN
ARG SL_PUBLIC_ORIGIN
RUN test -n "$SL_MEDIA_ORIGIN" || (echo 'SL_MEDIA_ORIGIN build arg is required' && exit 1)
ENV SL_MEDIA_ORIGIN=$SL_MEDIA_ORIGIN SL_PUBLIC_ORIGIN=$SL_PUBLIC_ORIGIN
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S web && adduser -S web -G web
COPY --from=build --chown=web:web /app/.next/standalone ./
COPY --from=build --chown=web:web /app/.next/static ./.next/static
COPY --from=build --chown=web:web /app/public ./public
USER web
EXPOSE 3000
CMD ["node", "server.js"]
