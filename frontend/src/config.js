export const config = {
  apiUrl: (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/$/, ''),
  tenantId: import.meta.env.VITE_ENTRA_TENANT_ID || '',
  clientId: import.meta.env.VITE_ENTRA_CLIENT_ID || '',
  apiScope: import.meta.env.VITE_API_SCOPE || '',
  gaMeasurementId: import.meta.env.VITE_GA_MEASUREMENT_ID || '',
  devToken: import.meta.env.DEV ? import.meta.env.VITE_DEV_TOKEN || '' : '',
};
