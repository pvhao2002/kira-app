import type {NextConfig} from 'next';

/**
 * Spec §13.4: CSP limits script, frame, media and connect. Images come from the media host (R2 in prod).
 * ponytail: script-src allows 'unsafe-inline' for Next's inline bootstrap; nonces would make every page dynamic
 * and drop ISR. Revisit with SRI/hash support when the pinned Next offers it for App Router.
 */
const media = process.env.SL_MEDIA_ORIGIN ?? '';
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: https://i.ytimg.com ${media}`.trim(),
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  'frame-src https://www.youtube-nocookie.com',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'"
].join('; ');

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  images: {unoptimized: true},
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        {key: 'Content-Security-Policy', value: csp},
        {key: 'X-Content-Type-Options', value: 'nosniff'},
        {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
        {key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()'}
      ]
    }];
  }
};

export default config;
