function required(env, name) {
  const value = env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function list(value) {
  return (value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function loadConfig(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';
  const devAuth = env.DEV_AUTH === 'true' && !isProduction;
  const store = env.STORE || (isProduction ? 'firestore' : 'memory');
  const storage = env.STORAGE || (isProduction ? 's3' : 'memory');

  return {
    port: Number(env.PORT || 8080),
    isProduction,
    allowedOrigins: list(env.ALLOWED_ORIGINS || 'http://localhost:5173'),
    auth: devAuth
      ? { mode: 'dev' }
      : {
          mode: 'entra',
          tenantId: required(env, 'ENTRA_TENANT_ID'),
          clientId: required(env, 'ENTRA_CLIENT_ID'),
          requiredScope: env.ENTRA_REQUIRED_SCOPE || 'access_as_user',
        },
    store,
    gcpProjectId: env.GCP_PROJECT_ID || env.GOOGLE_CLOUD_PROJECT,
    storage:
      storage === 's3'
        ? {
            mode: 's3',
            bucket: required(env, 'S3_BUCKET'),
            region: env.AWS_REGION || 'eu-north-1',
            roleArn: env.AWS_ROLE_ARN,
            tokenAudience: env.AWS_TOKEN_AUDIENCE || 'dolabim-api',
          }
        : { mode: 'memory' },
    callbackSecret: isProduction ? required(env, 'CALLBACK_HMAC_SECRET') : env.CALLBACK_HMAC_SECRET || 'local-dev-secret',
    weather: {
      latitude: Number(env.WEATHER_LATITUDE || 36.8969),
      longitude: Number(env.WEATHER_LONGITUDE || 30.7133),
      city: env.WEATHER_CITY || 'Antalya',
    },
  };
}
