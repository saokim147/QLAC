import { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getTemplateImageContentUrl,
  listAllCertificateTemplates,
  listCertificateTemplates,
  listPrintBatches,
  updateCertificateTemplate,
  uploadCertificateTemplateImage,
} from '../catalog';
import { confirmAllocation, recordStockReceipt } from '../custody';
import { loginWithCredentials, registerAccount } from '../auth';
import {
  ApiClientError,
  buildFieldErrorMap,
  httpClient,
  normalizeErrorField,
  normalizeOptionalString,
  onUnauthorized,
  setCsrfToken,
} from '../client';

const originalAdapter = httpClient.defaults.adapter;

/**
 * Replaces the httpClient transport with a mock so tests can assert on the exact
 * url/method/params/data axios would send, without any network.
 */
function stubTransport(
  respond: (config: InternalAxiosRequestConfig) => { status: number; data?: unknown } | AxiosError,
) {
  const transport = vi.fn(async (config: InternalAxiosRequestConfig) => {
    const result = respond(config);
    if (result instanceof AxiosError) throw result;
    return {
      data: result.data,
      status: result.status,
      statusText: '',
      headers: new AxiosHeaders({ 'content-type': 'application/json' }),
      config,
    };
  });
  httpClient.defaults.adapter = transport as AxiosAdapter;
  return transport;
}

function httpError(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
): AxiosError {
  return new AxiosError(
    `Request failed with status code ${status}`,
    AxiosError.ERR_BAD_RESPONSE,
    config,
    undefined,
    {
      data,
      status,
      statusText: String(status),
      headers: new AxiosHeaders({ 'content-type': 'application/json' }),
      config,
    },
  );
}

describe('api client contract gotchas', () => {
  afterEach(() => {
    httpClient.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
  });

  it('normalizes PUT wrapper prefixes (Template., Batch.) and PascalCase nested paths', () => {
    expect(normalizeErrorField('Template.Code')).toBe('code');
    expect(normalizeErrorField('Template.ReplacesTemplateId')).toBe('replacesTemplateId');
    expect(normalizeErrorField('Batch.Currency')).toBe('currency');
    expect(normalizeErrorField('Lines[0].SerialFrom')).toBe('lines[0].serialFrom');
    expect(normalizeErrorField('ToCustodianId')).toBe('toCustodianId');

    expect(
      buildFieldErrorMap([
        { field: 'Template.Code', code: 'NotEmptyValidator', message: 'Code is required.' },
        { field: 'Lines[0].SerialFrom', code: 'PredicateValidator', message: 'Bad serial.' },
      ]),
    ).toEqual({
      code: 'Code is required.',
      'lines[0].serialFrom': 'Bad serial.',
    });
  });

  it('normalizes blank strings to null for optional fields', () => {
    expect(normalizeOptionalString('')).toBeNull();
    expect(normalizeOptionalString('   ')).toBeNull();
    expect(normalizeOptionalString(null)).toBeNull();
    expect(normalizeOptionalString(undefined)).toBeNull();
    expect(normalizeOptionalString('  250000001  ')).toBe('250000001');
  });

  it('returns undefined on 204 No Content without unwrapping any envelope', async () => {
    const transport = stubTransport(() => ({ status: 204, data: '' }));

    const result = await confirmAllocation(42, {
      confirmedByCustodianId: 2,
      confirmedBy: 'qldl.angiang',
    });

    expect(result).toBeUndefined();
    const config = transport.mock.calls[0][0];
    expect(config.method).toBe('post');
    expect(config.url).toBe('/custody/allocations/42/confirm');
  });

  it('surfaces 400 validation errors with normalized fieldErrors and 409 conflicts cleanly', async () => {
    stubTransport((config) =>
      httpError(config, 400, {
        statusCode: 400,
        message: 'Validation failed.',
        data: null,
        success: false,
        errors: [{ field: 'Template.Code', code: 'NotEmpty', message: 'Code must not be empty.' }],
      }),
    );

    await expect(
      updateCertificateTemplate(1, {
        code: '',
        version: 1,
        name: 'Test',
        promulgationDecision: 'QD01',
        approvedAt: '2026-01-01',
        ownershipScope: 'HQ_SHARED',
        distributionUnitId: 1,
        managementUnitId: 3,
        trackingMode: 'QUANTITY',
        plyCount: 1,
        contentMode: 'WITH_CONTENT',
      }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof ApiClientError &&
        err.statusCode === 400 &&
        err.fieldErrors.code === 'Code must not be empty.'
      );
    });

    stubTransport((config) =>
      httpError(config, 409, {
        statusCode: 409,
        message: 'The serial schema is already used by an active certificate template.',
        data: null,
        success: false,
        errors: null,
      }),
    );

    await expect(
      listCertificateTemplates({ page: 1, pageSize: 20, sort: 'id', desc: false }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof ApiClientError &&
        err.statusCode === 409 &&
        err.message.includes('serial schema')
      );
    });
  });

  it('reports network failures (no response) as ApiClientError with status 0', async () => {
    stubTransport((config) =>
      new AxiosError('Network Error', AxiosError.ERR_NETWORK, config),
    );

    await expect(listPrintBatches()).rejects.toSatisfy((err: unknown) => {
      return err instanceof ApiClientError && err.statusCode === 0;
    });
  });

  it('serializes blank optional serials as null on stock receipt and allocation writes', async () => {
    const transport = stubTransport(() => ({
      status: 201,
      data: {
        statusCode: 201,
        message: 'Created',
        data: 10,
        errors: null,
        success: true,
      },
    }));

    const id = await recordStockReceipt({
      code: 'PN001',
      receivingCustodianId: 1,
      receivedOn: '2026-01-15',
      recordedBy: 'kt.tsc',
      attachmentRef: '   ',
      lines: [
        {
          templateId: 5,
          quantity: 100,
          packagingUnitId: 3,
          unitPrice: 1000,
          serialFrom: '',
          serialTo: '  ',
        },
      ],
    });

    expect(id).toBe(10);
    // axios's transformRequest JSON-stringifies object payloads before the adapter.
    const body = JSON.parse(transport.mock.calls[0][0].data as string) as Record<string, unknown>;
    expect(body.attachmentRef).toBeNull();
    expect((body.lines as Array<Record<string, unknown>>)[0].serialFrom).toBeNull();
    expect((body.lines as Array<Record<string, unknown>>)[0].serialTo).toBeNull();
  });

  it('puts every paging and filter option in the request params and returns the page', async () => {
    const transport = stubTransport(() => ({
      status: 200,
      data: {
        statusCode: 200,
        message: 'OK',
        data: {
          items: [{ id: 3 }, { id: 4 }],
          page: 2,
          pageSize: 2,
          totalCount: 5,
          totalPages: 3,
          hasPreviousPage: true,
          hasNextPage: true,
        },
        errors: null,
        success: true,
      },
    }));

    const page = await listCertificateTemplates({
      page: 2,
      pageSize: 2,
      sort: 'code',
      desc: true,
      search: 'GCN',
      lineOfBusiness: 'BH XeCG',
      trackingMode: 'SERIALIZED',
      ownershipScope: 'HQ_SHARED',
      status: 'ACTIVE',
    });
    const bare = await listCertificateTemplates({ page: 1, pageSize: 20, sort: 'id', desc: false });

    const full = transport.mock.calls[0][0];
    expect(full.url).toBe('/catalog/certificate-templates');
    expect(full.params).toEqual({
      page: 2,
      pageSize: 2,
      sort: 'code',
      desc: true,
      search: 'GCN',
      lineOfBusiness: 'BH XeCG',
      trackingMode: 'SERIALIZED',
      ownershipScope: 'HQ_SHARED',
      status: 'ACTIVE',
    });
    const bareParams = transport.mock.calls[1][0].params as Record<string, unknown>;
    expect(bareParams).toEqual({ page: 1, pageSize: 20, sort: 'id', desc: false });
    expect(page.items.map((t) => t.id)).toEqual([3, 4]);
    expect(page.totalCount).toBe(5);
    expect(bare.hasNextPage).toBe(true);
  });

  it('reads every template from the unpaged list', async () => {
    const transport = stubTransport(() => ({
      status: 200,
      data: {
        statusCode: 200,
        message: 'OK',
        data: [{ id: 1 }, { id: 2 }],
        errors: null,
        success: true,
      },
    }));

    const templates = await listAllCertificateTemplates();

    expect(transport.mock.calls[0][0].url).toBe('/catalog/certificate-templates/all');
    expect(templates).toHaveLength(2);
  });

  it('sends multipart FormData without overriding Content-Type on template image upload', async () => {
    const transport = stubTransport(() => ({
      status: 201,
      data: {
        statusCode: 201,
        message: 'Created',
        data: {
          id: 99,
          templateId: 12,
          kind: 'PLY',
          plyNumber: 2,
          caption: 'Liên 2 khách hàng',
          fileName: 'ply2.png',
          contentType: 'image/png',
          byteSize: 67,
          sha256Hash: 'abc123',
          sortOrder: 102,
          uploadedAt: '2026-12-16T07:00:00Z',
        },
        errors: null,
        success: true,
      },
    }));

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'ply2.png', {
      type: 'image/png',
    });
    const uploaded = await uploadCertificateTemplateImage(12, {
      file,
      kind: 'PLY',
      plyNumber: 2,
      caption: '  Liên 2 khách hàng  ',
    });

    expect(uploaded.id).toBe(99);
    const config = transport.mock.calls[0][0];
    expect(config.url).toBe('/catalog/certificate-templates/12/images');
    expect(config.headers).toBeInstanceOf(AxiosHeaders);
    // Explicit boundary-less multipart; the fetch adapter strips it so fetch sets the boundary.
    expect(config.headers.get('Content-Type')).toBe('multipart/form-data');
    expect(config.data).toBeInstanceOf(FormData);
    const formData = config.data as FormData;
    expect(formData.get('kind')).toBe('PLY');
    expect(formData.get('plyNumber')).toBe('2');
    expect(formData.get('caption')).toBe('Liên 2 khách hàng');
    expect(getTemplateImageContentUrl(12, 99)).toBe(
      '/api/v1/catalog/certificate-templates/12/images/99/content',
    );
  });

  it('trims credentials on BFF login/register, stores csrfToken, and suppresses session-expired 401 callback on login failure', async () => {
    setCsrfToken(null);
    const onUnauth = vi.fn();
    const unsubscribe = onUnauthorized(onUnauth);

    try {
      stubTransport((config) =>
        httpError(config, 401, {
          statusCode: 401,
          message: 'Tên đăng nhập hoặc mật khẩu không chính xác.',
          data: null,
          errors: null,
        }),
      );

      await expect(
        loginWithCredentials({ username: 'kt.tsc', password: 'wrong' }),
      ).rejects.toSatisfy(
        (err: unknown) => err instanceof ApiClientError && err.statusCode === 401,
      );
      expect(onUnauth).not.toHaveBeenCalled();

      await expect(listPrintBatches()).rejects.toSatisfy(
        (err: unknown) => err instanceof ApiClientError && err.statusCode === 401,
      );
      expect(onUnauth).toHaveBeenCalledTimes(1);

      const transport = stubTransport((config) => ({
        status: config.url === '/auth/register' ? 201 : 200,
        data: {
          statusCode: config.url === '/auth/register' ? 201 : 200,
          message: 'OK',
          data: {
            isAuthenticated: true,
            userId: 'u-1',
            username: 'nv.an',
            displayName: 'Nguyễn An',
            email: 'nv.an@qlac.local',
            roles: [],
            primaryCustodianId: null,
            allowedCustodianIds: [],
            isOnboarded: false,
            canEditCatalog: false,
            canOperateCustody: false,
            accessTokenExpiresAt: '2026-12-18T10:00:00Z',
            refreshTokenExpiresAt: '2026-12-18T10:30:00Z',
            csrfToken: 'csrf-from-bff',
          },
          errors: null,
        },
      }));

      const registered = await registerAccount({
        firstName: '  An  ',
        lastName: '  Nguyễn  ',
        email: '  nv.an@qlac.local  ',
        username: '  nv.an  ',
        password: '  KeepSpaces123!  ',
        confirmPassword: '  KeepSpaces123!  ',
      });
      expect(registered.username).toBe('nv.an');
      const regBody = JSON.parse(transport.mock.calls[0][0].data as string) as Record<
        string,
        string
      >;
      expect(regBody).toEqual({
        firstName: 'An',
        lastName: 'Nguyễn',
        email: 'nv.an@qlac.local',
        username: 'nv.an',
        password: '  KeepSpaces123!  ',
        confirmPassword: '  KeepSpaces123!  ',
      });

      // Subsequent mutating request automatically carries X-CSRF-TOKEN from register response
      await confirmAllocation(5, { confirmedByCustodianId: 1, confirmedBy: 'nv.an' }).catch(
        () => undefined,
      );
      expect(transport.mock.calls[1][0].headers.get('X-CSRF-TOKEN')).toBe('csrf-from-bff');
    } finally {
      unsubscribe();
      setCsrfToken(null);
    }
  });
});
