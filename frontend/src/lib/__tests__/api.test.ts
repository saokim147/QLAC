import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  ApiClientError,
  buildFieldErrorMap,
  normalizeErrorField,
  normalizeOptionalString,
} from '../api';

describe('api client contract gotchas', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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

  it('returns undefined on 204 No Content without attempting JSON parse', async () => {
    const jsonSpy = vi.fn(() => Promise.reject(new Error('should not parse body')));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 204,
        headers: new Headers(),
        json: jsonSpy,
      }),
    );

    const result = await api.confirmAllocation(42, {
      confirmedByCustodianId: 2,
      confirmedBy: 'qldl.angiang',
    });

    expect(result).toBeUndefined();
    expect(jsonSpy).not.toHaveBeenCalled();
  });

  it('surfaces 400 validation errors with normalized fieldErrors and 409 conflicts cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 400,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          statusCode: 400,
          message: 'Validation failed.',
          data: null,
          success: false,
          errors: [
            { field: 'Template.Code', code: 'NotEmpty', message: 'Code must not be empty.' },
          ],
        }),
      }),
    );

    await expect(
      api.updateCertificateTemplate(1, {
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

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 409,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          statusCode: 409,
          message: 'The serial schema is already used by an active certificate template.',
          data: null,
          success: false,
          errors: null,
        }),
      }),
    );

    await expect(
      api.listCertificateTemplates({ page: 1, pageSize: 20, sort: 'id', desc: false }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof ApiClientError &&
        err.statusCode === 409 &&
        err.message.includes('serial schema')
      );
    });
  });

  it('serializes blank optional serials as null on stock receipt and allocation writes', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        statusCode: 201,
        message: 'Created',
        data: 10,
        errors: null,
        success: true,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const id = await api.recordStockReceipt({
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
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.attachmentRef).toBeNull();
    expect(body.lines[0].serialFrom).toBeNull();
    expect(body.lines[0].serialTo).toBeNull();
  });

  it('puts every paging and filter option in the query string and returns the page', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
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
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const page = await api.listCertificateTemplates({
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
    const bare = await api.listCertificateTemplates({ page: 1, pageSize: 20, sort: 'id', desc: false });

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/v1/catalog/certificate-templates?page=2&pageSize=2&sort=code&desc=true&search=GCN&lineOfBusiness=BH+XeCG&trackingMode=SERIALIZED&ownershipScope=HQ_SHARED&status=ACTIVE',
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/v1/catalog/certificate-templates?page=1&pageSize=20&sort=id&desc=false',
    );
    expect(page.items.map((t) => t.id)).toEqual([3, 4]);
    expect(page.totalCount).toBe(5);
    expect(bare.hasNextPage).toBe(true);
  });

  it('reads every template from the unpaged list', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        statusCode: 200,
        message: 'OK',
        data: [{ id: 1 }, { id: 2 }],
        errors: null,
        success: true,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const templates = await api.listAllCertificateTemplates();

    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/catalog/certificate-templates/all');
    expect(templates).toHaveLength(2);
  });

  it('sends multipart FormData without overriding Content-Type on template image upload', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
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
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'ply2.png', {
      type: 'image/png',
    });
    const uploaded = await api.uploadCertificateTemplateImage(12, {
      file,
      kind: 'PLY',
      plyNumber: 2,
      caption: '  Liên 2 khách hàng  ',
    });

    expect(uploaded.id).toBe(99);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/catalog/certificate-templates/12/images');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.has('Content-Type')).toBe(false);
    expect(init.body).toBeInstanceOf(FormData);
    const formData = init.body as FormData;
    expect(formData.get('kind')).toBe('PLY');
    expect(formData.get('plyNumber')).toBe('2');
    expect(formData.get('caption')).toBe('Liên 2 khách hàng');
    expect(api.getTemplateImageContentUrl(12, 99)).toBe(
      '/api/v1/catalog/certificate-templates/12/images/99/content',
    );
  });
});
