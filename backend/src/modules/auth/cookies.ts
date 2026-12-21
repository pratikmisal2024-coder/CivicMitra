import type { Request, Response } from 'express';

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) {
    return cookies;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const name = pair.slice(0, eqIndex).trim();
    const rawValue = pair.slice(eqIndex + 1).trim();
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export function extractSessionToken(req: Request, cookieName: string): string | null {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) {
      return token;
    }
  }

  const cookies = parseCookies(req.header('cookie'));
  const cookieToken = cookies[cookieName];
  return cookieToken && cookieToken.length > 0 ? cookieToken : null;
}

export function setSessionCookie(
  res: Response,
  options: {
    cookieName: string;
    token: string;
    expiresAt: Date;
    secure: boolean;
  }
): void {
  const maxAgeSeconds = Math.max(0, Math.floor((options.expiresAt.getTime() - Date.now()) / 1000));
  const parts = [
    `${options.cookieName}=${encodeURIComponent(options.token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${options.expiresAt.toUTCString()}`,
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(
  res: Response,
  options: { cookieName: string; secure: boolean }
): void {
  const parts = [
    `${options.cookieName}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}
