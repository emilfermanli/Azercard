function decodeBase64Url(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    if (typeof atob === 'function') {
      return atob(padded);
    }
    return Buffer.from(padded, 'base64').toString('utf-8');
  } catch {
    return null;
  }
}

export function getAccessTokenExpiryMs(
  accessToken?: string | null,
  expireDate?: Date | string | null,
): number | null {
  if (!accessToken) return null;

  const parts = accessToken.split('.');
  if (parts.length === 3) {
    const decoded = decodeBase64Url(parts[1]);
    if (decoded) {
      try {
        const payload = JSON.parse(decoded) as { exp?: unknown };
        if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
          return payload.exp * 1000;
        }
      } catch {
        // Fallback to expireDate below
      }
    }
  }

  if (expireDate) {
    const ms = new Date(expireDate).getTime();
    if (Number.isFinite(ms)) {
      return ms;
    }
  }

  return null;
}

export function getAccessTokenRemainingMs(
  accessToken?: string | null,
  expireDate?: Date | string | null,
  clockSkewSeconds = 10,
): number | null {
  if (!accessToken) return null;
  const expiryMs = getAccessTokenExpiryMs(accessToken, expireDate);
  if (expiryMs === null) return null;
  return Math.max(0, expiryMs - Date.now() - clockSkewSeconds * 1000);
}

export function isAccessTokenExpired(
  accessToken?: string | null,
  expireDate?: Date | string | null,
  clockSkewSeconds = 10,
): boolean {
  if (!accessToken) return true;
  const expiryMs = getAccessTokenExpiryMs(accessToken, expireDate);
  if (expiryMs === null) return false;
  return expiryMs <= Date.now() + clockSkewSeconds * 1000;
}
