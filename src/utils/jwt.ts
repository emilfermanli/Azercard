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

export function isAccessTokenExpired(
  accessToken?: string | null,
  expireDate?: Date | string | null,
  clockSkewSeconds = 10,
): boolean {
  if (!accessToken) return true;

  const parts = accessToken.split('.');
  if (parts.length === 3) {
    const decoded = decodeBase64Url(parts[1]);
    if (decoded) {
      try {
        const payload = JSON.parse(decoded) as { exp?: unknown };
        if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
          const nowSeconds = Date.now() / 1000;
          return payload.exp <= nowSeconds + clockSkewSeconds;
        }
      } catch {
        // Fallback to expireDate below
      }
    }
  }

  if (expireDate) {
    const ms = new Date(expireDate).getTime();
    if (Number.isFinite(ms)) {
      return ms <= Date.now() + clockSkewSeconds * 1000;
    }
  }

  return false;
}
