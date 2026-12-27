import { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPrinter,
  getPrinter,
  getTemplateImageContentUrl,
  listAllCertificateTemplates,
  listAllPrinters,
  listCertificateTemplates,
  listAllPrintBatches,
  listPrinters,
  deletePrintBatch,
  retirePrinter,
  updateCertificateTemplate,
  updatePrinter,
  uploadCertificateTemplateImage,
} from '../catalog';
import {
  adjustAllocation,
  confirmAllocation,
  createAllocation,
  recordStockReceipt,
  submitAllocationRequest,
} from '../custody';
import { buildLoginUrl, buildRegisterUrl, getCurrentUser, logoutSession } from '../auth';
import {
  ApiClientError,
  buildFieldErrorMap,
  httpClient,
  normalizeErrorField,
  normalizeOptionalString,
  onUnauthorized,
  setCsrfToken,
} from '../client';
import { useLanguageStore } from '@/stores/language-store';

const originalAdapter = httpClient.defaults.adapter;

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

  it('normalizes PUT wrapper prefixes (Template., Batch., Printer.) and PascalCase nested paths', () => {
    expect(normalizeErrorField('Template.Code')).toBe('code');
    expect(normalizeErrorField('Template.ReplacesTemplateId')).toBe('replacesTemplateId');
    expect(normalizeErrorField('Batch.Currency')).toBe('currency');
    expect(normalizeErrorField('Printer.TaxCode')).toBe('taxCode');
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

  it('shows the refusal to change a received print batch in the chosen language', async () => {
    const refusal = 'This print batch cannot be edited or deleted because its stock has already been received.';
    stubTransport((config) => httpError(config, 409, { statusCode: 409, message: refusal, errors: null }));

    useLanguageStore.getState().reset();
    await expect(deletePrintBatch(5)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Không thể sửa hoặc xóa lô in này vì ấn chỉ của lô đã được nhập kho.',
    });

    useLanguageStore.getState().switchLanguage('en');
    await expect(deletePrintBatch(5)).rejects.toMatchObject({ statusCode: 409, message: refusal });
    useLanguageStore.getState().reset();
  });

  it('reports network failures (no response) as ApiClientError with status 0', async () => {
    stubTransport((config) =>
      new AxiosError('Network Error', AxiosError.ERR_NETWORK, config),
    );

    await expect(listAllPrintBatches()).rejects.toSatisfy((err: unknown) => {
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
    const body = JSON.parse(transport.mock.calls[0][0].data as string) as Record<string, unknown>;
    expect(body.attachmentRef).toBeNull();
    expect((body.lines as Array<Record<string, unknown>>)[0].serialFrom).toBeNull();
    expect((body.lines as Array<Record<string, unknown>>)[0].serialTo).toBeNull();

    await createAllocation({
      code: 'CP001',
      fromCustodianId: 1,
      toCustodianId: 2,
      allocatedOn: '2026-01-16',
      recordedBy: 'kt.tsc',
      receivingAgentCode: '   ',
      lines: [{ templateId: 5, quantity: 40, packagingUnitId: 3, serialFrom: '', serialTo: '  ' }],
    });

    expect(transport.mock.calls[1][0].url).toBe('/custody/allocations');
    const allocation = JSON.parse(transport.mock.calls[1][0].data as string) as Record<string, unknown>;
    expect(allocation.receivingAgentCode).toBeNull();
    expect((allocation.lines as Array<Record<string, unknown>>)[0].serialFrom).toBeNull();
    expect((allocation.lines as Array<Record<string, unknown>>)[0].serialTo).toBeNull();

    await adjustAllocation(7, {
      actingCustodianId: 1,
      toCustodianId: 2,
      reason: ' Giao thiếu ',
      receivingAgentCode: ' ',
      lines: [{ templateId: 5, quantity: 30, packagingUnitId: 3, serialFrom: '', serialTo: '' }],
    });
    const adjustment = transport.mock.calls[2][0];
    expect(adjustment.url).toBe('/custody/allocations/7/adjust');
    const adjustmentBody = typeof adjustment.data === 'string' ? JSON.parse(adjustment.data) : adjustment.data;
    expect(adjustmentBody).toMatchObject({
      reason: 'Giao thiếu',
      receivingAgentCode: null,
      lines: [{ quantity: 30, serialFrom: null, serialTo: null }],
    });

    await submitAllocationRequest({
      code: 'DN1',
      requestingCustodianId: 2,
      requestedOn: '2026-01-10',
      receivingAgentCode: '',
      note: ' ',
      lines: [{ templateId: 5, quantity: 40 }],
    });
    const submitted = transport.mock.calls[3][0];
    expect(submitted.url).toBe('/custody/allocation-requests');
    expect(JSON.parse(submitted.data as string)).toMatchObject({ receivingAgentCode: null, note: null });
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

  it('reads, creates, updates and retires printers with trimmed payloads and normalized blanks', async () => {
    const transport = stubTransport((config) => {
      if (config.method === 'post') {
        return {
          status: 201,
          data: { statusCode: 201, message: 'Created', data: 7, errors: null, success: true },
        };
      }
      if (config.method === 'put' || config.method === 'delete') {
        return { status: 204, data: '' };
      }
      if (config.url === '/catalog/printers/all') {
        return {
          status: 200,
          data: {
            statusCode: 200,
            message: 'OK',
            data: [{ id: 1, name: 'Nhà in 1', taxCode: '0301', address: null, businessLine: null, status: 'ACTIVE' }],
            errors: null,
            success: true,
          },
        };
      }
      if (config.url === '/catalog/printers/7') {
        return {
          status: 200,
          data: {
            statusCode: 200,
            message: 'OK',
            data: { id: 7, name: 'Nhà in 7', taxCode: '0307', address: null, businessLine: null, status: 'RETIRED' },
            errors: null,
            success: true,
          },
        };
      }
      return {
        status: 200,
        data: {
          statusCode: 200,
          message: 'OK',
          data: {
            items: [{ id: 1 }],
            page: 1,
            pageSize: 20,
            totalCount: 1,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
          },
          errors: null,
          success: true,
        },
      };
    });

    const all = await listAllPrinters();
    expect(all).toHaveLength(1);
    expect(transport.mock.calls[0][0].url).toBe('/catalog/printers/all');

    const page = await listPrinters({ page: 1, pageSize: 20, search: 'In', status: 'ACTIVE', sort: 'name', desc: false });
    expect(page.totalCount).toBe(1);
    expect(transport.mock.calls[1][0].params).toEqual({
      page: 1,
      pageSize: 20,
      search: 'In',
      status: 'ACTIVE',
      sort: 'name',
      desc: false,
    });

    const newId = await createPrinter({
      name: '  Nhà in Mới  ',
      taxCode: '  0307778889  ',
      address: '   ',
      businessLine: '  In biểu mẫu  ',
    });
    expect(newId).toBe(7);
    expect(JSON.parse(transport.mock.calls[2][0].data as string)).toEqual({
      name: 'Nhà in Mới',
      taxCode: '0307778889',
      address: null,
      businessLine: 'In biểu mẫu',
    });

    await updatePrinter(7, { name: ' Nhà in 7 ', taxCode: ' 0307 ', address: '', businessLine: null });
    expect(transport.mock.calls[3][0].url).toBe('/catalog/printers/7');
    expect(JSON.parse(transport.mock.calls[3][0].data as string)).toEqual({
      name: 'Nhà in 7',
      taxCode: '0307',
      address: null,
      businessLine: null,
    });

    await retirePrinter(7);
    expect(transport.mock.calls[4][0].method).toBe('delete');
    expect(transport.mock.calls[4][0].url).toBe('/catalog/printers/7');

    const detail = await getPrinter(7);
    expect(detail.status).toBe('RETIRED');
  });

  it('sends the template image upload as FormData with normalized fields', async () => {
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
    expect(config.data).toBeInstanceOf(FormData);
    const formData = config.data as FormData;
    expect(formData.get('kind')).toBe('PLY');
    expect(formData.get('plyNumber')).toBe('2');
    expect(formData.get('caption')).toBe('Liên 2 khách hàng');
    expect(getTemplateImageContentUrl(12, 99)).toBe(
      '/api/v1/catalog/certificate-templates/12/images/99/content',
    );
  });

  it('builds OIDC redirect URLs, syncs csrfToken from /auth/me, clears it on logout, and notifies 401 listeners', async () => {
    setCsrfToken(null);
    const onUnauth = vi.fn();
    const unsubscribe = onUnauthorized(onUnauth);

    try {
      expect(buildLoginUrl('/')).toBe('/api/v1/auth/login?returnUrl=%2F');
      expect(buildRegisterUrl('/#/templates')).toBe(
        '/api/v1/auth/register?returnUrl=%2F%23%2Ftemplates',
      );

      stubTransport((config) =>
        httpError(config, 401, {
          statusCode: 401,
          message: 'Authentication required.',
          data: null,
          errors: null,
        }),
      );

      await expect(listAllPrintBatches()).rejects.toSatisfy(
        (err: unknown) => err instanceof ApiClientError && err.statusCode === 401,
      );
      expect(onUnauth).toHaveBeenCalledTimes(1);

      const transport = stubTransport((config) => {
        if (config.url === '/auth/logout') {
          return {
            status: 200,
            data: {
              statusCode: 200,
              message: 'OK',
              data: { logoutUrl: 'http://localhost:8180/realms/qlac/protocol/openid-connect/logout' },
              errors: null,
            },
          };
        }
        return {
          status: 200,
          data: {
            statusCode: 200,
            message: 'OK',
            data: {
              isAuthenticated: true,
              userId: 'u-1',
              username: 'kt.tsc',
              displayName: 'Kế toán Trụ sở chính',
              email: 'kt.tsc@qlac.local',
              roles: ['catalog_editor', 'custody_operator'],
              primaryCustodianId: 1,
              allowedCustodianIds: [1],
              isOnboarded: true,
              viewableCustodianIds: [1],
              permissions: { 'catalog.write': [1], 'stock.receive': [1] },
              accessTokenExpiresAt: '2026-12-18T10:00:00Z',
              refreshTokenExpiresAt: '2026-12-18T10:30:00Z',
              csrfToken: 'csrf-from-oidc-session',
            },
            errors: null,
          },
        };
      });

      const me = await getCurrentUser();
      expect(me.username).toBe('kt.tsc');

      await confirmAllocation(5, { confirmedByCustodianId: 1, confirmedBy: 'kt.tsc' }).catch(
        () => undefined,
      );
      expect(transport.mock.calls[1][0].headers.get('X-CSRF-TOKEN')).toBe('csrf-from-oidc-session');

      const logout = await logoutSession('/');
      expect(logout.logoutUrl).toContain('/protocol/openid-connect/logout');

      expect(transport.mock.calls[2][0].headers.get('X-CSRF-TOKEN')).toBe('csrf-from-oidc-session');
      await confirmAllocation(5, { confirmedByCustodianId: 1, confirmedBy: 'kt.tsc' });
      expect(transport.mock.calls[3][0].url).toBe('/custody/allocations/5/confirm');
      expect(transport.mock.calls[3][0].headers.has('X-CSRF-TOKEN')).toBe(false);
    } finally {
      unsubscribe();
      setCsrfToken(null);
    }
  });
});
