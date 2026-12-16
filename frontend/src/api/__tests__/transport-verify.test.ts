import { afterAll, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { uploadCertificateTemplateImage } from '../catalog';
import { confirmAllocation } from '../custody';
import { httpClient } from '../client';

// Real-transport verification (no adapter mock): the fetch adapter must send
// FormData as multipart/form-data WITH a boundary, and JSON posts as application/json,
// despite axios >= 1.21 force-defaulting unset content types to urlencoded.
describe('real fetch-adapter transport', () => {
  const seen: Array<{ contentType: string; body: string }> = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ contentType: String(req.headers['content-type'] ?? ''), body });
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ statusCode: 201, message: 'OK', data: 1, errors: null, success: true }));
    });
  });
  let port = 0;

  it('sends FormData as multipart with boundary and JSON as application/json', async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as { port: number }).port;
    httpClient.defaults.baseURL = `http://127.0.0.1:${port}`;

    const file = new File([new Uint8Array([1, 2, 3])], 'ply.png', { type: 'image/png' });
    await uploadCertificateTemplateImage(12, {
      file,
      kind: 'PLY',
      plyNumber: 2,
      caption: 'Liên 2',
    });

    await confirmAllocation(42, {
      confirmedByCustodianId: 2,
      confirmedBy: 'kt.tsc',
    });

    expect(seen[0].contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(seen[0].body).toContain('Content-Disposition: form-data; name="kind"');
    expect(seen[1].contentType).toBe('application/json');
    expect(JSON.parse(seen[1].body).confirmedBy).toBe('kt.tsc');
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
});
