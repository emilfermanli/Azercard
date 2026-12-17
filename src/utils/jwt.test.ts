import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  getAccessTokenExpiryMs,
  getAccessTokenRemainingMs,
  isAccessTokenExpired,
} from './jwt';

function makeJwt(expSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ exp: expSeconds })).toString('base64url');
  return `${header}.${payload}.sig`;
}

describe('JWT expiry and remaining lifetime helpers', () => {
  it('treats missing or past-exp tokens as expired', () => {
    assert.equal(isAccessTokenExpired(null), true);
    assert.equal(isAccessTokenExpired(''), true);

    const pastExp = Math.floor(Date.now() / 1000) - 60;
    const expiredJwt = makeJwt(pastExp);
    assert.equal(isAccessTokenExpired(expiredJwt), true);
    assert.equal(getAccessTokenRemainingMs(expiredJwt), 0);
  });

  it('respects clockSkewSeconds boundary on unexpired JWTs', () => {
    const soonExp = Math.floor(Date.now() / 1000) + 5;
    const soonJwt = makeJwt(soonExp);
    assert.equal(isAccessTokenExpired(soonJwt, null, 10), true);
    assert.equal(isAccessTokenExpired(soonJwt, null, 0), false);

    const futureExp = Math.floor(Date.now() / 1000) + 600;
    const futureJwt = makeJwt(futureExp);
    assert.equal(isAccessTokenExpired(futureJwt, null, 10), false);
    assert.equal(getAccessTokenExpiryMs(futureJwt), futureExp * 1000);
    const remaining = getAccessTokenRemainingMs(futureJwt, null, 10);
    assert.ok(remaining !== null && remaining > 500_000 && remaining <= 590_000);
  });

  it('falls back to expireDate when token has no JWT exp claim', () => {
    const pastIso = new Date(Date.now() - 30_000).toISOString();
    const futureIso = new Date(Date.now() + 120_000).toISOString();

    assert.equal(isAccessTokenExpired('opaque-token', pastIso), true);
    assert.equal(isAccessTokenExpired('opaque-token', futureIso), false);
    assert.equal(getAccessTokenRemainingMs('opaque-token', pastIso), 0);
    assert.equal(getAccessTokenRemainingMs('opaque-token', null), null);
  });
});
