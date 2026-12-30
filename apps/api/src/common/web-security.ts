import type { NextFunction, Request, Response } from 'express';

const READS = new Set(['GET', 'HEAD']);
const POLICY = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

const sameHost = (origin: string, host: string | undefined) =>
  URL.canParse(origin) && new URL(origin).host === host;

export function securityHeaders(request: Request, response: Response, next: NextFunction) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('Content-Security-Policy', POLICY);
  if (request.path.startsWith('/api')) response.setHeader('Cache-Control', 'no-store');
  next();
}

/** The session cookie is SameSite=Strict. This also turns away writes sent from another site. */
export function refuseOtherSites(request: Request, response: Response, next: NextFunction) {
  const { origin, host } = request.headers;
  if (!READS.has(request.method) && origin && !sameHost(origin, host)) {
    response.status(403).json({ message: 'This request came from another site.' });
    return;
  }
  next();
}
