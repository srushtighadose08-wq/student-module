import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSafeExternalUrl, normalizeExternalUrl } from '../src/lib/studentCore.js';
import { SupabaseRpcError } from '../src/lib/supabase.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const supabaseOrigin = 'https://ckkoqqpeqnybksveocuk.supabase.co';

test('external academic URLs require HTTPS and reject malformed or credentialed URLs', () => {
  assert.equal(normalizeExternalUrl('https://example.org/resource'), 'https://example.org/resource');
  for (const value of [
    'not a URL',
    'http://example.org/resource',
    'javascript:alert(1)',
    'data:text/html,hi',
    '//example.org/resource',
    'https://user:password@example.org/resource',
    'https://example.org/\u0000resource',
  ]) {
    assert.throws(() => normalizeExternalUrl(value));
  }
  assert.equal(getSafeExternalUrl('not a URL'), null);
  assert.equal(getSafeExternalUrl('https://user:password@example.org/'), null);
});

test('internal application navigation remains separate from external URL validation', async () => {
  assert.equal(getSafeExternalUrl('/student/dashboard'), null);
  const routes = await readFile(path.join(root, 'src/portals/student/StudentRoutes.jsx'), 'utf8');
  const portals = await readFile(path.join(root, 'src/pages/PortalSelection.jsx'), 'utf8');
  assert.match(routes, /path: '\/student'/);
  assert.match(portals, /<Link[^>]+to=\{destination\}/);
});

test('Vercel headers are valid, apply to all routes, and preserve the SPA rewrite', async () => {
  const config = JSON.parse(await readFile(path.join(root, 'vercel.json'), 'utf8'));
  assert.ok(config.rewrites.some((rule) => rule.source === '/(.*)' && rule.destination === '/index.html'));
  const rule = config.headers.find((entry) => entry.source === '/(.*)');
  assert.ok(rule);

  const headers = Object.fromEntries(rule.headers.map(({ key, value }) => [key.toLowerCase(), value]));
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.equal(headers['x-frame-options'], 'DENY');
  assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.equal(headers['permissions-policy'], 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');

  const csp = headers['content-security-policy-report-only'];
  assert.ok(csp);
  assert.equal(headers['content-security-policy'], undefined);
  const directives = Object.fromEntries(csp.split(';').map((part) => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }));
  assert.deepEqual(directives['default-src'], ["'self'"]);
  assert.deepEqual(directives['script-src'], ["'self'"]);
  assert.ok(!csp.includes("'unsafe-eval'"));
  assert.ok(!directives['script-src'].includes("'unsafe-inline'"));
  assert.ok(directives['style-src-attr'].includes("'unsafe-inline'"));
  assert.ok(directives['img-src'].includes('blob:'));
  assert.ok(directives['img-src'].includes('data:'));
  assert.ok(directives['worker-src'].includes('blob:'));
});

test('CSP explicitly permits configured Supabase HTTPS, Realtime WSS, and storage media', async () => {
  const config = JSON.parse(await readFile(path.join(root, 'vercel.json'), 'utf8'));
  const rule = config.headers.find((entry) => entry.source === '/(.*)');
  const csp = rule.headers.find(({ key }) => key.toLowerCase() === 'content-security-policy-report-only').value;
  const directives = Object.fromEntries(csp.split(';').map((part) => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }));
  const realtimeOrigin = `wss://${new URL(supabaseOrigin).host}`;

  assert.ok(directives['connect-src'].includes(supabaseOrigin));
  assert.ok(directives['connect-src'].includes(realtimeOrigin));
  assert.ok(directives['img-src'].includes(supabaseOrigin));
  assert.ok(directives['media-src'].includes(supabaseOrigin));
  assert.ok(csp.includes('frame-src'));
  assert.ok(csp.includes('manifest-src'));
});

test('backend error messages shown to users do not expose SQL details or stack traces', () => {
  const error = new SupabaseRpcError('internal_function_name', {
    message: 'permission denied for schema private; SQLSTATE 42501',
    code: '42501',
  });
  assert.equal(error.message, 'The requested operation could not be completed. Please try again.');
  assert.doesNotMatch(error.stack, /internal_function_name|private|42501|permission denied/);
  assert.equal(error.cause.message, 'permission denied for schema private; SQLSTATE 42501');
});

test('new-tab external links and signed URL windows retain opener protection', async () => {
  const sourceFiles = [
    'src/portals/student/pages/AssignmentDetailPage.jsx',
    'src/portals/faculty/pages/FacultyEvaluationsPage.jsx',
    'src/portals/faculty/pages/FacultyMaterialsPage.jsx',
  ];
  for (const file of sourceFiles) {
    const source = await readFile(path.join(root, file), 'utf8');
    assert.match(source, /rel="noopener noreferrer"/);
  }
  const materialSource = await readFile(path.join(root, 'src/portals/faculty/pages/FacultyMaterialsPage.jsx'), 'utf8');
  assert.match(materialSource, /getSafeExternalUrl/);
  assert.doesNotMatch(materialSource, /href=\{material\.external_url\}/);

  const allSource = await Promise.all(sourceFiles.map((file) => readFile(path.join(root, file), 'utf8')));
  const windowOpenFiles = [
    'src/portals/student/pages/AssignmentDetailPage.jsx',
    'src/portals/student/pages/StudyMaterialsPage.jsx',
    'src/portals/faculty/pages/FacultyAssignmentsPage.jsx',
    'src/portals/faculty/pages/FacultyEvaluationsPage.jsx',
    'src/portals/faculty/pages/FacultyMaterialsPage.jsx',
  ];
  const sources = await Promise.all(windowOpenFiles.map((file) => readFile(path.join(root, file), 'utf8')));
  assert.ok(sources.every((source) => /window\.open\([^;]+, '_blank', 'noopener,noreferrer'\)/.test(source)));
  assert.equal(allSource.length, 3);
});

test('frontend contains no unsafe HTML/script execution APIs', async () => {
  const sourceRoot = path.join(root, 'src');
  const unsafePatterns = [
    /dangerouslySetInnerHTML/,
    /\.innerHTML\b/,
    /\.outerHTML\b/,
    /document\.write\s*\(/,
    /\beval\s*\(/,
    /\bnew\s+Function\b/,
    /createElement\s*\(\s*['"]script['"]/,
  ];
  const visit = async (directory) => {
    const entries = await import('node:fs/promises').then(({ readdir }) => readdir(directory, { withFileTypes: true }));
    const files = [];
    for (const entry of entries) {
      const location = path.join(directory, entry.name);
      if (entry.isDirectory()) files.push(...await visit(location));
      else if (/\.(js|jsx)$/.test(entry.name)) files.push(location);
    }
    return files;
  };
  const files = await visit(sourceRoot);
  const matches = [];
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const pattern of unsafePatterns) {
      if (pattern.test(source)) matches.push(`${path.relative(root, file)}:${pattern}`);
    }
  }
  assert.deepEqual(matches, []);
});
