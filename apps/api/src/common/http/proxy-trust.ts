import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * One reverse proxy (nginx, `deploy/nginx/jwel.conf.template`) stands in front
 * of the API, and it appends the caller's address to `X-Forwarded-For`.
 * Trusting exactly one hop makes `req.ip` that address, which is what the rate
 * limiter counts by (`STD-SECURITY` rule 7).
 *
 * Never `true`: that would believe the leftmost entry, which the caller writes.
 * If another proxy or a CDN is ever added in front, raise this by one.
 */
export const TRUSTED_PROXY_HOPS = 1;

export function trustReverseProxy(app: NestExpressApplication): void {
  app.set('trust proxy', TRUSTED_PROXY_HOPS);
}
