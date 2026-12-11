export function createMemoryStorage({ baseUrl = 'http://localhost:4566/dolabim-local' } = {}) {
  const removed = [];

  return {
    removed,
    async createUpload(key, contentType) {
      return {
        url: baseUrl,
        fields: { key, 'Content-Type': contentType },
        maxBytes: 10 * 1024 * 1024,
        expiresIn: 300,
      };
    },
    async viewUrl(key) {
      return `${baseUrl}/${key}?signed=local`;
    },
    async remove(keys) {
      removed.push(...keys.filter(Boolean));
    },
  };
}
