import { InteractionRequiredAuthError, createStandardPublicClientApplication } from '@azure/msal-browser';
import { config } from './config.js';

function decodeClaims(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return {};
  }
}

function createDevAuth(token) {
  const claims = decodeClaims(token);
  const user = { name: claims.name || 'Geliştirici', username: claims.preferred_username || claims.upn || token };
  return {
    mode: 'dev',
    async start() {
      return user;
    },
    async signIn() {},
    async signOut() {},
    async getToken() {
      return token;
    },
  };
}

function createEntraAuth() {
  const scopes = [config.apiScope];
  let client;

  const toUser = (account) => (account ? { name: account.name || account.username, username: account.username } : null);

  return {
    mode: 'entra',
    async start() {
      client = await createStandardPublicClientApplication({
        auth: {
          clientId: config.clientId,
          authority: `https://login.microsoftonline.com/${config.tenantId}`,
          redirectUri: `${window.location.origin}/`,
          postLogoutRedirectUri: `${window.location.origin}/`,
        },
        cache: { cacheLocation: 'sessionStorage' },
      });
      const result = await client.handleRedirectPromise();
      if (result?.account) client.setActiveAccount(result.account);
      const account = client.getActiveAccount() || client.getAllAccounts()[0] || null;
      if (account) client.setActiveAccount(account);
      return { user: toUser(account), justSignedIn: Boolean(result?.account) };
    },
    async signIn() {
      await client.loginRedirect({ scopes, prompt: 'select_account' });
    },
    async signOut() {
      await client.logoutRedirect({ account: client.getActiveAccount() });
    },
    async getToken() {
      const account = client.getActiveAccount();
      if (!account) throw new Error('Oturum bulunamadı.');
      try {
        const result = await client.acquireTokenSilent({ scopes, account });
        return result.accessToken;
      } catch (error) {
        if (error instanceof InteractionRequiredAuthError) {
          await client.acquireTokenRedirect({ scopes, account });
        }
        throw error;
      }
    },
  };
}

export function createAuth() {
  if (config.devToken) {
    const auth = createDevAuth(config.devToken);
    return {
      ...auth,
      async start() {
        return { user: await auth.start(), justSignedIn: false };
      },
    };
  }
  return createEntraAuth();
}
