import { createRemoteJWKSet, jwtVerify } from 'jose';

export function createEntraVerifier({ tenantId, clientId, requiredScope = 'access_as_user', keySet }) {
  const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;
  const jwks =
    keySet || createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));

  return async function verifyAccessToken(token) {
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience: [clientId, `api://${clientId}`],
      clockTolerance: 60,
    });
    const scopes = typeof payload.scp === 'string' ? payload.scp.split(' ') : [];
    if (requiredScope && !scopes.includes(requiredScope)) {
      throw new Error('Required scope is missing');
    }
    if (payload.tid && payload.tid !== tenantId) {
      throw new Error('Token is from another tenant');
    }
    if (!payload.oid) {
      throw new Error('Token has no object id');
    }
    return {
      id: payload.oid,
      name: payload.name || '',
      email: payload.preferred_username || '',
    };
  };
}

export function createDevVerifier() {
  return async function verifyDevToken(token) {
    if (!/^[a-zA-Z0-9-]{3,64}$/.test(token)) throw new Error('Invalid dev token');
    return { id: token, name: `Geliştirici ${token}`, email: `${token}@localhost` };
  };
}

export function requireUser(verifyAccessToken) {
  return async function authenticate(req, res, next) {
    const match = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '');
    if (!match) {
      return res.status(401).json({ error: 'unauthorized', message: 'Giriş yapmanız gerekiyor.' });
    }
    try {
      req.user = await verifyAccessToken(match[1]);
      return next();
    } catch {
      return res.status(401).json({ error: 'invalid_token', message: 'Oturumunuz geçersiz veya süresi dolmuş.' });
    }
  };
}
