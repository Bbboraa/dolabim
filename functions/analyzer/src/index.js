import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { createHandler } from './handler.js';

const s3Client = new S3Client({});
const ssmClient = new SSMClient({});
let cachedSecret = null;

async function getSecret() {
  if (cachedSecret) return cachedSecret;
  const { Parameter } = await ssmClient.send(
    new GetParameterCommand({ Name: process.env.CALLBACK_SECRET_PARAMETER, WithDecryption: true }),
  );
  cachedSecret = Parameter.Value;
  return cachedSecret;
}

const s3 = {
  async getObject(bucket, key) {
    const response = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    return Buffer.from(await response.Body.transformToByteArray());
  },
  async putObject(bucket, key, body, contentType) {
    await s3Client.send(
      new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, CacheControl: 'private, max-age=86400' }),
    );
  },
};

export const handler = createHandler({ s3, getSecret, apiUrl: process.env.API_URL });
