import { describe, expect, it } from 'vitest';
import {
  buildAgentTransferFormSchema,
  toAgentTransferPayload,
  type AgentTransferFormValues,
} from '@/schema/agentTransferFormSchema';
import {
  templateFormSchema,
  type TemplateFormValues,
} from '@/schema/templateFormSchema';
import {
  buildPrintBatchFormSchema,
  type PrintBatchFormValues,
} from '@/schema/printBatchFormSchema';
import {
  buildStockReceiptFormSchema,
  type StockReceiptFormValues,
} from '@/schema/stockReceiptFormSchema';
import {
  buildRecallReturnFormSchema,
  recallRequestFormSchema,
  type RecallReturnFormValues,
} from '@/schema/recallFormSchema';
import {
  buildDeclarationFormSchema,
  toDeclarationPayload,
  type DeclarationFormValues,
} from '@/schema/declarationFormSchema';
import { allocationRequestFormSchema } from '@/schema/requestFormSchema';
import {
  buildAllocationFormSchema,
  type AllocationFormValues,
} from '@/schema/allocationFormSchema';
import {
  agentFormSchema,
  buildTerminationFormSchema,
  contractFormSchema,
  toContractPayload,
} from '@/schema/agentFormSchema';
import { loginFormSchema, registerFormSchema } from '@/schema/authFormSchema';
import type { PublicationTemplate } from '@/types/catalog';

function template(overrides: Partial<PublicationTemplate> = {}): PublicationTemplate {
  return {
    id: 1,
    code: 'T1',
    version: 1,
    name: 'Template 1',
    itemKind: 'CERTIFICATE',
    lineOfBusiness: null,
    insuredObject: null,
    insuranceProductRef: null,
    promulgationDecision: 'QĐ-01',
    approvedAt: '2026-01-01',
    approvedBy: null,
    status: 'ACTIVE',
    ownershipScope: 'HQ_SHARED',
    ownerUnitId: null,
    replacesTemplateId: null,
    distributionUnitId: 1,
    managementUnitId: 3,
    certificateDetail: null,
    ...overrides,
  };
}

const serializedTemplate = template({
  id: 6,
  certificateDetail: {
    templateId: 6,
    trackingMode: 'SERIALIZED',
    serialSchemaId: 6,
    plyCount: 2,
    contentMode: 'WITH_CONTENT',
  },
});

const quantityTemplate = template({
  id: 7,
  certificateDetail: {
    templateId: 7,
    trackingMode: 'QUANTITY',
    serialSchemaId: null,
    plyCount: 1,
    contentMode: 'BLANK',
  },
});

function templateValues(overrides: Partial<TemplateFormValues> = {}): TemplateFormValues {
  return {
    code: 'T1',
    version: '1',
    name: 'Template 1',
    promulgationDecision: 'QĐ-01',
    approvedAt: '2026-01-01',
    approvedBy: '',
    lineOfBusiness: '',
    insuredObject: '',
    insuranceProductRef: '',
    distributionUnitId: '1',
    managementUnitId: '3',
    ownershipScope: 'HQ_SHARED',
    ownerUnitId: '',
    trackingMode: 'SERIALIZED',
    serialSchemaId: '6',
    plyCount: '2',
    contentMode: 'WITH_CONTENT',
    replacesTemplateId: '',
    ...overrides,
  };
}

function batchValues(overrides: Partial<PrintBatchFormValues> = {}): PrintBatchFormValues {
  return {
    templateId: '6',
    printerId: '1',
    printedOn: '2026-01-01',
    quantity: '100',
    quantityUnitId: '1',
    unitCost: '5000',
    currency: 'VND',
    serialFrom: 'AC-00001',
    serialTo: 'AC-01000',
    ...overrides,
  };
}

describe('templateFormSchema', () => {
  it('accepts a complete form and trims string values', () => {
    const parsed = templateFormSchema.parse(templateValues({ code: '  T1  ' }));
    expect(parsed.code).toBe('T1');
  });

  it('rejects empty required fields with per-field errors', () => {
    const result = templateFormSchema.safeParse(templateValues({ code: '', name: '' }));
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('code');
      expect(paths).toContain('name');
    }
  });

  it('requires owner unit for BRANCH_LOCKED and serial schema for SERIALIZED', () => {
    const result = templateFormSchema.safeParse(
      templateValues({ ownershipScope: 'BRANCH_LOCKED', serialSchemaId: '' }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => `${i.path.join('.')}:${i.message}`);
      expect(messages).toContain('ownerUnitId:Chọn đơn vị sở hữu.');
      expect(messages).toContain('serialSchemaId:Chọn Serial Schema.');
    }
  });

  it('rejects a non-positive integer version and ply count', () => {
    expect(templateFormSchema.safeParse(templateValues({ version: '0' })).success).toBe(false);
    expect(templateFormSchema.safeParse(templateValues({ plyCount: '1.5' })).success).toBe(false);
  });
});

describe('buildPrintBatchFormSchema', () => {
  const schema = buildPrintBatchFormSchema([serializedTemplate, quantityTemplate]);

  it('accepts a valid serialized batch range', () => {
    expect(schema.safeParse(batchValues()).success).toBe(true);
  });

  it('requires and validates the serial range only for SERIALIZED templates', () => {
    const missing = schema.safeParse(batchValues({ serialFrom: '', serialTo: '' }));
    expect(missing.success).toBe(false);

    const badOrder = schema.safeParse(
      batchValues({ serialFrom: 'AC-00100', serialTo: 'AC-00050' }),
    );
    expect(badOrder.success).toBe(false);

    expect(
      schema.safeParse(batchValues({ templateId: '7', serialFrom: '', serialTo: '' })).success,
    ).toBe(true);
  });

  it('enforces a 3-character currency and non-negative unit cost', () => {
    expect(schema.safeParse(batchValues({ currency: 'VN' })).success).toBe(false);
    expect(schema.safeParse(batchValues({ unitCost: '-1' })).success).toBe(false);
  });
});

describe('buildStockReceiptFormSchema', () => {
  const templateById = new Map<string, PublicationTemplate>([
    ['6', serializedTemplate],
    ['7', quantityTemplate],
  ]);
  const schema = buildStockReceiptFormSchema(templateById);

  function receiptValues(
    overrides: Partial<StockReceiptFormValues> = {},
    line: Partial<StockReceiptFormValues['lines'][number]> = {},
  ): StockReceiptFormValues {
    return {
      receivingCustodianId: '1',
      receivedOn: '2026-01-01',
      recordedBy: 'user',
      attachmentRef: '',
      lines: [
        {
          printBatchId: '1',
          templateId: '6',
          quantity: '10',
          packagingUnitId: '1',
          unitPrice: '0',
          serialFrom: 'AC-00001',
          serialTo: 'AC-00100',
          ...line,
        },
      ],
      ...overrides,
    };
  }

  it('accepts a divisible serialized line', () => {
    expect(schema.safeParse(receiptValues()).success).toBe(true);
  });

  it('rejects a missing print batch', () => {
    const result = schema.safeParse(receiptValues({}, { printBatchId: '' }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['lines', 0, 'printBatchId']);
    }
  });

  it('flags a non-divisible range on the quantity field', () => {
    const result = schema.safeParse(
      receiptValues({}, { serialFrom: 'AC-00001', serialTo: 'AC-00100', quantity: '7' }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['lines', 0, 'quantity']);
    }
  });

  it('requires serials for SERIALIZED lines and forbids them for QUANTITY lines', () => {
    const missing = schema.safeParse(receiptValues({}, { serialFrom: '', serialTo: '' }));
    expect(missing.success).toBe(false);

    const stray = schema.safeParse(
      receiptValues({}, { templateId: '7', serialFrom: 'AC-00001', serialTo: 'AC-00100' }),
    );
    expect(stray.success).toBe(false);
  });

  it('rejects an empty line array', () => {
    expect(schema.safeParse(receiptValues({ lines: [] })).success).toBe(false);
  });
});

describe('buildAllocationFormSchema', () => {
  const templateById = new Map<string, PublicationTemplate>([['6', serializedTemplate]]);
  const schema = buildAllocationFormSchema(templateById);

  function allocationValues(
    overrides: Partial<AllocationFormValues> = {},
    line: Partial<AllocationFormValues['lines'][number]> = {},
  ): AllocationFormValues {
    return {
      fromCustodianId: '1',
      toCustodianId: '2',
      allocatedOn: '2026-01-01',
      recordedBy: 'user',
      receivingAgentCode: '',
      reason: '',
      lines: [
        {
          templateId: '6',
          quantity: '10',
          packagingUnitId: '1',
          serialFrom: 'AC-00001',
          serialTo: 'AC-00100',
          multiRangeText: '',
          ...line,
        },
      ],
      ...overrides,
    };
  }

  it('accepts a valid allocation', () => {
    expect(schema.safeParse(allocationValues()).success).toBe(true);
  });

  it('needs a reason only when adjusting', () => {
    const adjusting = buildAllocationFormSchema(templateById, { needsReason: true });

    expect(adjusting.safeParse(allocationValues({ reason: ' ' })).error?.issues.map((i) => i.path)).toEqual([['reason']]);
    expect(adjusting.safeParse(allocationValues({ reason: 'Giao thiếu' })).success).toBe(true);
  });

  it('gives no more serials than were requested, over all lines', () => {
    const answering = buildAllocationFormSchema(templateById, { requested: [{ id: 1, templateId: 6, quantity: 100 }] });
    const values = allocationValues();
    const extra = { ...values.lines[0], quantity: '1', serialFrom: 'AC-00201', serialTo: 'AC-00201' };

    expect(answering.safeParse(values).success).toBe(true);
    expect(
      answering.safeParse({ ...values, lines: [...values.lines, extra] }).error?.issues.map((i) => i.path),
    ).toEqual([['lines', 1, 'quantity']]);
  });

  const recipientErrors = (fromCustodianId: string, toCustodianId: string) =>
    schema
      .safeParse(allocationValues({ fromCustodianId, toCustodianId }))
      .error?.issues.map((i) => i.path.join('.'));

  it('sends to a direct subordinate', () => {
    expect(recipientErrors('2', '101')).toBeUndefined();
  });

  it.each([
    ['itself', '1', '1'],
    ['a sibling', '2', '3'],
    ['its superior', '2', '1'],
    ['a grandchild', '1', '101'],
    ["another branch's department", '3', '101'],
  ])('does not send to %s', (_, from, to) => {
    expect(recipientErrors(from, to)).toEqual(['toCustodianId']);
  });

  it('validates serial ranges per line like receipts', () => {
    const result = schema.safeParse(
      allocationValues({}, { serialFrom: 'XX-00001', serialTo: 'AC-00100' }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['lines', 0, 'serialFrom']);
    }
  });
});

describe('authFormSchema', () => {
  it('trims login username while preserving exact password characters', () => {
    const parsed = loginFormSchema.parse({
      username: '  kt.tsc  ',
      password: '  Qlac@123  ',
    });
    expect(parsed.username).toBe('kt.tsc');
    expect(parsed.password).toBe('  Qlac@123  ');
    expect(loginFormSchema.safeParse({ username: '   ', password: '' }).success).toBe(false);
  });

  it('validates registration fields and password confirmation match', () => {
    const valid = registerFormSchema.safeParse({
      lastName: '  Nguyễn Văn ',
      firstName: ' An ',
      username: ' nv.an_01 ',
      email: ' nv.an@qlac.local ',
      password: 'Qlac@1234',
      confirmPassword: 'Qlac@1234',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.username).toBe('nv.an_01');
      expect(valid.data.email).toBe('nv.an@qlac.local');
    }

    const mismatch = registerFormSchema.safeParse({
      lastName: 'Nguyễn',
      firstName: 'An',
      username: 'nv.an',
      email: 'nv.an@qlac.local',
      password: 'Qlac@1234',
      confirmPassword: 'Qlac@9999',
    });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) {
      expect(mismatch.error.issues.map((i) => i.path.join('.'))).toContain('confirmPassword');
    }

    const badChars = registerFormSchema.safeParse({
      lastName: 'Nguyễn',
      firstName: 'An',
      username: 'nv an!',
      email: 'not-an-email',
      password: 'short',
      confirmPassword: 'short',
    });
    expect(badChars.success).toBe(false);
    if (!badChars.success) {
      const paths = badChars.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('username');
      expect(paths).toContain('email');
      expect(paths).toContain('password');
    }
  });
});

describe('allocationRequestFormSchema', () => {
  const line = { templateId: '6', quantity: '40' };
  const values = { requestedOn: '2026-12-01', receivingAgentCode: '', note: '', lines: [line] };
  const errorPaths = (overrides: Partial<typeof values>) =>
    allocationRequestFormSchema.safeParse({ ...values, ...overrides }).error?.issues.map((i) => i.path.join('.'));

  it('accepts a complete request', () => {
    expect(errorPaths({})).toBeUndefined();
  });

  it.each([
    ['no lines', { lines: [] }, 'lines'],
    ['a quantity of 0', { lines: [{ ...line, quantity: '0' }] }, 'lines.0.quantity'],
    ['two lines for one template', { lines: [line, line] }, 'lines.1.templateId'],
  ])('rejects %s', (_, overrides, field) => {
    expect(errorPaths(overrides)).toEqual([field]);
  });
});

describe('recall schemas', () => {
  const messages = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[] }> } }) =>
    result.error?.issues.map((i) => i.path.join('.')) ?? [];

  const request = {
    subordinateCustodianId: '2',
    requestedOn: '2026-12-10',
    dueOn: '',
    reason: 'Dư tồn',
    lines: [{ templateId: '6', quantity: '20' }],
  };

  it('accepts a complete recall request', () => {
    expect(recallRequestFormSchema.safeParse(request).success).toBe(true);
  });

  it.each([
    ['a blank reason', { reason: ' ' }, 'reason'],
    ['a due date before the request date', { dueOn: '2026-12-09' }, 'dueOn'],
    ['two lines for one template', { lines: [...request.lines, ...request.lines] }, 'lines.1.templateId'],
  ])('rejects a recall request with %s', (_, overrides, field) => {
    expect(messages(recallRequestFormSchema.safeParse({ ...request, ...overrides }))).toEqual([field]);
  });

  const returnSchema = buildRecallReturnFormSchema(
    [
      { id: 1, templateId: 6, quantity: 20 },
      { id: 2, templateId: 7, quantity: 5 },
    ],
    new Map([
      ['6', serializedTemplate],
      ['7', quantityTemplate],
    ]),
  );
  const returnErrors = (serialFrom: string, serialTo: string, quantity: string, shortfallReason: string) => {
    const values: RecallReturnFormValues = {
      returnedOn: '2026-12-10',
      scheduleRef: '',
      shortfallReason,
      lines: [
        { templateId: '6', quantity: '', serialFrom, serialTo },
        { templateId: '7', quantity, serialFrom: '', serialTo: '' },
      ],
    };
    return messages(returnSchema.safeParse(values));
  };

  it.each([
    ['everything requested', 'AC-00001', 'AC-00020', '5', ''],
    ['less with a reason', 'AC-00001', 'AC-00019', '5', 'Mất 1 tờ'],
  ])('accepts returning %s', (_, from, to, quantity, reason) => {
    expect(returnErrors(from, to, quantity, reason)).toEqual([]);
  });

  it.each([
    ['more serials than requested', 'AC-00001', 'AC-00021', '5', '', 'lines.0.serialFrom'],
    ['a larger quantity than requested', 'AC-00001', 'AC-00020', '6', '', 'lines.1.quantity'],
    ['less without a reason', 'AC-00001', 'AC-00019', '5', '', 'shortfallReason'],
    ['a wrong prefix', 'XX-00001', 'AC-00020', '5', 'x', 'lines.0.serialFrom'],
  ])('rejects returning %s', (_, from, to, quantity, reason, field) => {
    expect(returnErrors(from, to, quantity, reason)).toEqual([field]);
  });
});

describe('temporary declaration schema', () => {
  const templateById = new Map([
    ['6', serializedTemplate],
    ['7', quantityTemplate],
  ]);
  const values: DeclarationFormValues = {
    holderCustodianId: '101',
    retailAgentId: 'UNIT',
    issuedOn: '2026-01-10',
    issuedTime: '14:00',
    source: 'FAX',
    lines: [
      { templateId: '6', quantity: '', serialFrom: 'AC-00005', serialTo: '' },
      { templateId: '7', quantity: '3', serialFrom: '', serialTo: '' },
    ],
  };
  const errorPaths = (overrides: Partial<DeclarationFormValues>) =>
    buildDeclarationFormSchema(templateById)
      .safeParse({ ...values, ...overrides })
      .error?.issues.map((i) => i.path.join('.'));

  const [serialLine, quantityLine] = values.lines;

  it('accepts a complete declaration', () => {
    expect(errorPaths({})).toBeUndefined();
  });

  it.each<[string, Partial<DeclarationFormValues>, string]>([
    ['no unit', { holderCustodianId: '' }, 'holderCustodianId'],
    ['no time', { issuedTime: '' }, 'issuedTime'],
    ['a future date', { issuedOn: '2999-01-01' }, 'issuedTime'],
    ['no source', { source: '' as 'FAX' }, 'source'],
    ['no lines', { lines: [] }, 'lines'],
    ['a wrong prefix', { lines: [{ ...serialLine, serialFrom: 'XX-1' }] }, 'lines.0.serialFrom'],
    ['a reversed range', { lines: [{ ...serialLine, serialTo: 'AC-00004' }] }, 'lines.0.serialFrom'],
    ['a quantity of 0', { lines: [{ ...quantityLine, quantity: '0' }] }, 'lines.0.quantity'],
  ])('rejects a declaration with %s', (_, overrides, field) => {
    expect(errorPaths(overrides)).toEqual([field]);
  });

  it('sends a single serial as a range of one and the local time as an instant', () => {
    expect(toDeclarationPayload(values, 2, templateById)).toEqual({
      declaringCustodianId: 2,
      holderCustodianId: 101,
      retailAgentId: null,
      issuedAt: new Date(2026, 0, 10, 14, 0).toISOString(),
      source: 'FAX',
      lines: [
        { templateId: 6, quantity: null, serialFrom: 'AC-00005', serialTo: 'AC-00005' },
        { templateId: 7, quantity: 3, serialFrom: null, serialTo: null },
      ],
    });
  });
});

describe('agent transfer schema', () => {
  const templateById = new Map([
    ['6', serializedTemplate],
    ['7', quantityTemplate],
  ]);
  const values: AgentTransferFormValues = {
    retailAgentId: '5',
    transferredOn: '2026-01-10',
    note: '',
    lines: [
      { templateId: '6', quantity: '', serialFrom: ' AC-00005 ', serialTo: 'AC-00009' },
      { templateId: '7', quantity: '3', serialFrom: '', serialTo: '' },
    ],
  };
  const parse = (overrides: Partial<AgentTransferFormValues>) =>
    buildAgentTransferFormSchema(templateById).safeParse({ ...values, ...overrides });
  const errorPaths = (overrides: Partial<AgentTransferFormValues>) =>
    parse(overrides).error?.issues.map((i) => i.path.join('.'));

  const [serialLine, quantityLine] = values.lines;

  it.each<[string, Partial<AgentTransferFormValues>, string]>([
    ['no agent', { retailAgentId: '' }, 'retailAgentId'],
    ['a future date', { transferredOn: '2999-01-01' }, 'transferredOn'],
    ['no lines', { lines: [] }, 'lines'],
    ['a wrong prefix', { lines: [{ ...serialLine, serialFrom: 'XX-1' }] }, 'lines.0.serialFrom'],
    ['a fractional quantity', { lines: [{ ...quantityLine, quantity: '1.5' }] }, 'lines.0.quantity'],
  ])('rejects a transfer with %s', (_, overrides, field) => {
    expect(errorPaths(overrides)).toEqual([field]);
  });

  it('sends serials or a quantity for each line', () => {
    const parsed = parse({});
    expect(parsed.success && toAgentTransferPayload(parsed.data, 'FROM_AGENT', 2, templateById)).toEqual({
      direction: 'FROM_AGENT',
      custodianId: 2,
      retailAgentId: 5,
      transferredOn: '2026-01-10',
      note: '',
      lines: [
        { templateId: 6, quantity: null, serialFrom: 'AC-00005', serialTo: 'AC-00009' },
        { templateId: 7, quantity: 3, serialFrom: null, serialTo: null },
      ],
    });
  });
});

describe('agent and contract forms', () => {
  const agent = {
    code: ' DL-AG-01 ',
    name: 'Nguyễn Văn An',
    managingCustodianId: '2',
    contractNumber: '',
    startsOn: '',
    endsOn: '',
  };
  const errorPaths = (overrides: Partial<typeof agent>) =>
    agentFormSchema.safeParse({ ...agent, ...overrides }).error?.issues.map((i) => i.path.join('.'));

  it('registers an agent with or without a contract', () => {
    expect(agentFormSchema.parse(agent).code).toBe('DL-AG-01');
    expect(errorPaths({ contractNumber: 'HD-1', startsOn: '2026-01-02', endsOn: '2026-01-02' })).toBeUndefined();
  });

  it.each([
    ['a blank name', { name: ' ' }, 'name'],
    ['no unit', { managingCustodianId: '' }, 'managingCustodianId'],
    ['a contract number without a start date', { contractNumber: 'HD-1' }, 'startsOn'],
    ['a start date without a contract number', { startsOn: '2026-01-01' }, 'contractNumber'],
    [
      'a contract that ends before it starts',
      { contractNumber: 'HD-1', startsOn: '2026-01-02', endsOn: '2026-01-01' },
      'endsOn',
    ],
  ])('rejects an agent with %s', (_, overrides, field) => {
    expect(errorPaths(overrides)).toEqual([field]);
  });

  it('sends a contract without an end date as open-ended', () => {
    const values = contractFormSchema.parse({ contractNumber: ' HD-1 ', startsOn: '2026-01-01', endsOn: '' });
    expect(toContractPayload(values)).toEqual({ contractNumber: 'HD-1', startsOn: '2026-01-01', endsOn: null });
  });

  const terminationErrors = (endsOn: string | null, terminatedOn: string, reason: string) =>
    buildTerminationFormSchema({ startsOn: '2026-01-01', endsOn })
      .safeParse({ terminatedOn, reason })
      .error?.issues.map((i) => i.path.join('.'));

  it.each([
    ['on its first day', '2026-12-31', '2026-01-01'],
    ['on its last day', '2026-12-31', '2026-12-31'],
    ['on any later day when it has no end date', null, '2030-01-01'],
  ])('ends a contract %s', (_, endsOn, terminatedOn) => {
    expect(terminationErrors(endsOn, terminatedOn, 'Nghỉ việc')).toBeUndefined();
  });

  it.each([
    ['before its first day', '2026-12-31', '2025-12-31', 'Nghỉ việc', 'terminatedOn'],
    ['after its last day', '2026-12-31', '2027-01-01', 'Nghỉ việc', 'terminatedOn'],
    ['without a reason', null, '2026-06-01', ' ', 'reason'],
  ])('does not end a contract %s', (_, endsOn, terminatedOn, reason, field) => {
    expect(terminationErrors(endsOn, terminatedOn, reason)).toEqual([field]);
  });
});
