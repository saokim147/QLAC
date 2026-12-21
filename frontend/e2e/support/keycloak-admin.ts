import { expect, request, type APIRequestContext } from '@playwright/test';

/**
 * Arranges Keycloak state the UI cannot (seeding an admin account, cleaning up registered
 * users) through the master-realm Admin REST API of the dev Keycloak started by Aspire.
 */
const KEYCLOAK_URL = process.env.E2E_KEYCLOAK_URL ?? 'http://localhost:8180';
const KEYCLOAK_ADMIN_USER = process.env.E2E_KEYCLOAK_ADMIN_USER ?? 'admin';
const KEYCLOAK_ADMIN_PASSWORD = process.env.E2E_KEYCLOAK_ADMIN_PASSWORD ?? 'admin123';
const REALM_ADMIN = `${KEYCLOAK_URL}/admin/realms/qlac`;

/** Admin account the user-administration specs sign in as (password is the seeded default). */
export const E2E_ADMIN_USERNAME = 'e2e.admin';
export const E2E_DEFAULT_PASSWORD = 'Qlac@123';

async function adminContext(): Promise<APIRequestContext> {
  const anon = await request.newContext();
  const tokenRes = await anon.post(`${KEYCLOAK_URL}/realms/master/protocol/openid-connect/token`, {
    form: {
      grant_type: 'password',
      client_id: 'admin-cli',
      username: KEYCLOAK_ADMIN_USER,
      password: KEYCLOAK_ADMIN_PASSWORD,
    },
  });
  expect(tokenRes.ok(), 'Keycloak master admin token').toBe(true);
  const { access_token: token } = (await tokenRes.json()) as { access_token: string };
  await anon.dispose();
  return request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
}

async function findUserId(kc: APIRequestContext, username: string): Promise<string | null> {
  const res = await kc.get(`${REALM_ADMIN}/users`, { params: { username, exact: 'true' } });
  expect(res.ok(), `look up Keycloak user ${username}`).toBe(true);
  const users = (await res.json()) as { id: string }[];
  return users[0]?.id ?? null;
}

/**
 * Ensures `e2e.admin` exists with a permanent password and the `admin` realm role
 * (the bootstrapped default admin has a temporary password, unusable in unattended runs).
 */
export async function ensureE2eAdmin(): Promise<void> {
  const kc = await adminContext();
  try {
    let id = await findUserId(kc, E2E_ADMIN_USERNAME);
    if (!id) {
      const created = await kc.post(`${REALM_ADMIN}/users`, {
        data: {
          username: E2E_ADMIN_USERNAME,
          email: `${E2E_ADMIN_USERNAME}@qlac.local`,
          firstName: 'E2E',
          lastName: 'Admin',
          enabled: true,
          emailVerified: true,
        },
      });
      expect(created.status(), 'create e2e admin').toBe(201);
      id = await findUserId(kc, E2E_ADMIN_USERNAME);
    }

    const reset = await kc.put(`${REALM_ADMIN}/users/${id}/reset-password`, {
      data: { type: 'password', value: E2E_DEFAULT_PASSWORD, temporary: false },
    });
    expect(reset.status(), 'set e2e admin password').toBe(204);

    const roleRes = await kc.get(`${REALM_ADMIN}/roles/admin`);
    expect(roleRes.ok(), 'admin realm role exists').toBe(true);
    const granted = await kc.post(`${REALM_ADMIN}/users/${id}/role-mappings/realm`, {
      data: [await roleRes.json()],
    });
    expect(granted.status(), 'grant admin role').toBe(204);
  } finally {
    await kc.dispose();
  }
}

/** Deletes a realm user if present; used to clean up self-registered accounts. */
export async function deleteKeycloakUser(username: string): Promise<void> {
  const kc = await adminContext();
  try {
    const id = await findUserId(kc, username);
    if (id) await kc.delete(`${REALM_ADMIN}/users/${id}`);
  } finally {
    await kc.dispose();
  }
}
