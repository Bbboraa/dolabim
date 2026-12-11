import { DeleteObjectsCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const UPLOAD_EXPIRES_SECONDS = 300;
const VIEW_EXPIRES_SECONDS = 900;

export function createS3Storage({ bucket, region, credentials, client }) {
  const s3 = client || new S3Client({ region, credentials });

  return {
    async createUpload(key, contentType) {
      const { url, fields } = await createPresignedPost(s3, {
        Bucket: bucket,
        Key: key,
        Conditions: [
          ['content-length-range', 1, MAX_UPLOAD_BYTES],
          ['eq', '$Content-Type', contentType],
        ],
        Fields: { 'Content-Type': contentType },
        Expires: UPLOAD_EXPIRES_SECONDS,
      });
      return { url, fields, maxBytes: MAX_UPLOAD_BYTES, expiresIn: UPLOAD_EXPIRES_SECONDS };
    },
    async viewUrl(key) {
      return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: VIEW_EXPIRES_SECONDS });
    },
    async remove(keys) {
      const objects = keys.filter(Boolean).map((Key) => ({ Key }));
      if (objects.length === 0) return;
      await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects, Quiet: true } }));
    },
  };
}
