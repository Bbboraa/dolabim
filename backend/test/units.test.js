import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { createEntraVerifier } from '../src/auth.js';
import { createGoogleWebIdentityProvider } from '../src/aws-credentials.js';
import { isValidSignature, signPayload } from '../src/hmac.js';
import { pairHarmony, seasonForTemperature, suggestOutfit } from '../src/outfit.js';
import { nameDetectedColors, nearestPaletteColor } from '../src/palette.js';
import { createWeatherService } from '../src/weather.js';

const TENANT = '9c14f60f-44b7-43ef-9af9-fd89e5878d23';
const CLIENT = '11111111-2222-3333-4444-555555555555';

async function tokenFactory() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256' };
  const keySet = createLocalJWKSet({ keys: [jwk] });
  const sign = (claims, { issuer = `https://login.microsoftonline.com/${TENANT}/v2.0`, audience = CLIENT, expires = '1h' } = {}) =>
    new SignJWT({ tid: TENANT, oid: 'aaaaaaaa-0000-0000-0000-000000000001', name: 'Test', scp: 'access_as_user', ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expires)
      .sign(privateKey);
  return { keySet, sign };
}

describe('Entra token verification', () => {
  it('accepts a valid token and returns the user', async () => {
    const { keySet, sign } = await tokenFactory();
    const verify = createEntraVerifier({ tenantId: TENANT, clientId: CLIENT, keySet });
    const user = await verify(await sign({}));
    assert.equal(user.id, 'aaaaaaaa-0000-0000-0000-000000000001');
  });

  it('accepts the api:// audience form', async () => {
    const { keySet, sign } = await tokenFactory();
    const verify = createEntraVerifier({ tenantId: TENANT, clientId: CLIENT, keySet });
    await verify(await sign({}, { audience: `api://${CLIENT}` }));
  });

  it('rejects wrong issuer, audience, scope, tenant and expired tokens', async () => {
    const { keySet, sign } = await tokenFactory();
    const verify = createEntraVerifier({ tenantId: TENANT, clientId: CLIENT, keySet });
    const bad = [
      await sign({}, { issuer: 'https://login.microsoftonline.com/other/v2.0' }),
      await sign({}, { audience: 'another-app' }),
      await sign({ scp: 'User.Read' }),
      await sign({ tid: 'another-tenant' }),
      await sign({}, { expires: Math.floor(Date.now() / 1000) - 3600 }),
    ];
    for (const token of bad) {
      await assert.rejects(verify(token));
    }
  });

  it('rejects a token signed by another key', async () => {
    const { keySet } = await tokenFactory();
    const { sign } = await tokenFactory();
    const verify = createEntraVerifier({ tenantId: TENANT, clientId: CLIENT, keySet });
    await assert.rejects(verify(await sign({})));
  });
});

describe('HMAC signatures', () => {
  it('validates a fresh signature and rejects tampering', () => {
    const now = Date.now();
    const body = '{"a":1}';
    const signature = signPayload('secret', String(now), body);
    assert.equal(isValidSignature({ secret: 'secret', timestamp: String(now), signature, body, now }), true);
    assert.equal(isValidSignature({ secret: 'secret', timestamp: String(now), signature, body: '{"a":2}', now }), false);
    assert.equal(isValidSignature({ secret: 'secret', timestamp: String(now), signature: 'zz', body, now }), false);
  });
});

describe('palette', () => {
  it('maps detected colours to Turkish names', () => {
    assert.equal(nearestPaletteColor('#000000').name, 'Siyah');
    assert.equal(nearestPaletteColor('#ffffff').name, 'Beyaz');
    assert.equal(nearestPaletteColor('#1a2540').name, 'Lacivert');
    assert.equal(nearestPaletteColor('#d40000').name, 'Kırmızı');
  });

  it('merges shades that get the same name', () => {
    const named = nameDetectedColors([
      { hex: '#111111', share: 0.4 },
      { hex: '#1a1a1a', share: 0.3 },
      { hex: '#f5f5f5', share: 0.3 },
      { hex: 'not-a-colour', share: 1 },
    ]);
    assert.deepEqual(
      named.map((color) => [color.name, color.share]),
      [
        ['Siyah', 0.7],
        ['Beyaz', 0.3],
      ],
    );
  });
});

describe('outfit rules', () => {
  const colour = (name, hue, neutral = false) => ({ name, hue, neutral });

  it('scores colour pairs', () => {
    assert.equal(pairHarmony(colour('Lacivert', 222, true), colour('Kırmızı', 6)).score, 1.5);
    assert.equal(pairHarmony(colour('Mavi', 211), colour('Turuncu', 24)).score, 2);
    assert.equal(pairHarmony(colour('Yeşil', 146), colour('Mor', 270)).score, 0.5);
    assert.equal(pairHarmony(colour('Kırmızı', 6), colour('Sarı', 47)).score, -2);
  });

  it('picks the season from the temperature', () => {
    assert.equal(seasonForTemperature(5), 'kis');
    assert.equal(seasonForTemperature(18), 'ara');
    assert.equal(seasonForTemperature(30), 'yaz');
    assert.equal(seasonForTemperature(null), null);
  });

  it('avoids clashing colours', () => {
    const item = (id, category, color) => ({ id, category, status: 'ready', season: 'hepsi', primaryColor: color });
    const items = [
      item('t1', 'ust', colour('Kırmızı', 6)),
      item('b1', 'alt', colour('Sarı', 47)),
      item('b2', 'alt', colour('Lacivert', 222, true)),
      item('s1', 'ayakkabi', colour('Beyaz', 0, true)),
    ];
    for (let run = 0; run < 20; run += 1) {
      const { outfit } = suggestOutfit(items, { temperature: 20, topChoices: 1, random: Math.random });
      assert.deepEqual(
        outfit.items.map((piece) => piece.id),
        ['t1', 'b2', 's1'],
      );
    }
  });
});

describe('weather service', () => {
  it('reads and caches the current temperature', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return { ok: true, json: async () => ({ current: { temperature_2m: 17.6, weather_code: 2 } }) };
    };
    const weather = createWeatherService({ latitude: 1, longitude: 2, city: 'Antalya', fetchImpl });
    assert.deepEqual(await weather(), { city: 'Antalya', temperature: 18, description: 'Parçalı bulutlu', code: 2 });
    await weather();
    assert.equal(calls, 1);
  });

  it('returns null when the service fails', async () => {
    const weather = createWeatherService({ latitude: 1, longitude: 2, city: 'Antalya', fetchImpl: async () => ({ ok: false, status: 500 }) });
    assert.equal(await weather(), null);
  });
});

describe('Google to AWS credentials', () => {
  it('assumes the role once and reuses the credentials', async () => {
    let calls = 0;
    const stsClient = {
      send: async (command) => {
        calls += 1;
        assert.equal(command.input.WebIdentityToken, 'google-token');
        assert.equal(command.input.RoleArn, 'arn:aws:iam::123:role/test');
        return {
          Credentials: {
            AccessKeyId: 'AK',
            SecretAccessKey: 'SK',
            SessionToken: 'ST',
            Expiration: new Date(Date.now() + 3600 * 1000),
          },
        };
      },
    };
    const provider = createGoogleWebIdentityProvider({
      roleArn: 'arn:aws:iam::123:role/test',
      region: 'eu-north-1',
      audience: 'dolabim-api',
      stsClient,
      getToken: async () => 'google-token',
    });
    const [first, second] = await Promise.all([provider(), provider()]);
    await provider();
    assert.equal(first.accessKeyId, 'AK');
    assert.equal(second.sessionToken, 'ST');
    assert.equal(calls, 1);
  });
});
