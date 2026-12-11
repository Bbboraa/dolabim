import { AssumeRoleWithWebIdentityCommand, STSClient } from '@aws-sdk/client-sts';

const METADATA_IDENTITY_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity';
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export async function fetchGoogleIdentityToken(audience, fetchImpl = fetch) {
  const url = `${METADATA_IDENTITY_URL}?audience=${encodeURIComponent(audience)}&format=full`;
  const response = await fetchImpl(url, { headers: { 'Metadata-Flavor': 'Google' } });
  if (!response.ok) throw new Error(`Metadata server returned ${response.status}`);
  return (await response.text()).trim();
}

export function createGoogleWebIdentityProvider({
  roleArn,
  region,
  audience,
  sessionName = 'dolabim-api',
  stsClient,
  getToken = () => fetchGoogleIdentityToken(audience),
  now = Date.now,
}) {
  const sts = stsClient || new STSClient({ region });
  let cached = null;
  let pending = null;

  async function assumeRole() {
    const token = await getToken();
    const { Credentials } = await sts.send(
      new AssumeRoleWithWebIdentityCommand({
        RoleArn: roleArn,
        RoleSessionName: sessionName,
        WebIdentityToken: token,
        DurationSeconds: 3600,
      }),
    );
    return {
      accessKeyId: Credentials.AccessKeyId,
      secretAccessKey: Credentials.SecretAccessKey,
      sessionToken: Credentials.SessionToken,
      expiration: new Date(Credentials.Expiration),
    };
  }

  return async function credentials() {
    if (cached && cached.expiration.getTime() - now() > REFRESH_MARGIN_MS) return cached;
    if (!pending) {
      pending = assumeRole()
        .then((fresh) => {
          cached = fresh;
          return fresh;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}
