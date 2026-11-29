// Club logos. Public files served by CloudFront from /assets/* (never anything secret). S3 in production, memory in tests.
export function createMemoryAssets() {
  const files = new Map();
  return {
    files,
    async put(key, bytes, contentType) { files.set(key, { bytes, contentType }); },
    async delete(key) { files.delete(key); },
    async deletePrefix(prefix) { for (const k of [...files.keys()]) if (k.startsWith(prefix)) files.delete(k); },
  };
}

export async function createS3Assets({ bucket }) {
  const { S3Client, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command } = await import('@aws-sdk/client-s3');
  const s3 = new S3Client({});
  const remove = (key) => s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  return {
    async put(key, bytes, contentType) {
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }));
    },
    delete: remove,
    async deletePrefix(prefix) {
      let token;
      do {
        const r = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
        for (const object of r.Contents ?? []) await remove(object.Key);
        token = r.NextContinuationToken;
      } while (token);
    },
  };
}
