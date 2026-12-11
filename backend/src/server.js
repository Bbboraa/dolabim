import { createApp } from './app.js';
import { createDevVerifier, createEntraVerifier } from './auth.js';
import { createGoogleWebIdentityProvider } from './aws-credentials.js';
import { loadConfig } from './config.js';
import { createMemoryStorage } from './storage/memory.js';
import { createS3Storage } from './storage/s3.js';
import { createFirestoreStore } from './store/firestore.js';
import { createMemoryStore } from './store/memory.js';
import { createWeatherService } from './weather.js';

const config = loadConfig();

const verifyAccessToken = config.auth.mode === 'dev' ? createDevVerifier() : createEntraVerifier(config.auth);

const store = config.store === 'firestore' ? createFirestoreStore({ projectId: config.gcpProjectId }) : createMemoryStore();

function buildStorage() {
  if (config.storage.mode !== 's3') return createMemoryStorage();
  const credentials = config.storage.roleArn
    ? createGoogleWebIdentityProvider({
        roleArn: config.storage.roleArn,
        region: config.storage.region,
        audience: config.storage.tokenAudience,
      })
    : undefined;
  return createS3Storage({ bucket: config.storage.bucket, region: config.storage.region, credentials });
}

const app = createApp({
  verifyAccessToken,
  store,
  storage: buildStorage(),
  callbackSecret: config.callbackSecret,
  currentWeather: createWeatherService(config.weather),
  allowedOrigins: config.allowedOrigins,
});

const server = app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      severity: 'INFO',
      message: 'Dolabım API started',
      port: config.port,
      store: config.store,
      storage: config.storage.mode,
      auth: config.auth.mode,
    }),
  );
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
