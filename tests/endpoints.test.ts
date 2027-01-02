import { describe, expect, it } from 'vitest';
import { POST as enquiryPost } from '../src/pages/api/enquiries';
import { GET as robotsGet } from '../src/pages/robots.txt';
import { GET as sitemapGet } from '../src/pages/sitemap.xml';
import {
  GET as adminEnqGet,
  PATCH as adminEnqPatch,
  DELETE as adminEnqDelete,
} from '../src/pages/api/admin/enquiries/index';
import { GET as adminExportGet } from '../src/pages/api/admin/enquiries/export';
import {
  GET as adminSvcGet,
  POST as adminSvcPost,
  DELETE as adminSvcDelete,
} from '../src/pages/api/admin/services/index';
import { DELETE as adminPrjDelete } from '../src/pages/api/admin/projects/index';
import { DELETE as adminFaqDelete } from '../src/pages/api/admin/faqs/index';
import {
  GET as adminSettingsGet,
  PATCH as adminSettingsPatch,
} from '../src/pages/api/admin/settings/index';
import {
  POST as adminMediaPost,
  DELETE as adminMediaDelete,
} from '../src/pages/api/admin/media/index';
import { POST as updatePwPost } from '../src/pages/api/auth/update-password';
import { POST as loginPost } from '../src/pages/api/auth/login';
import { GET as publicProjSlugGet } from '../src/pages/api/projects/[slug]';
import {
  GET as adminPrjDetailGet,
  PATCH as adminPrjDetailPatch,
  DELETE as adminPrjDetailDelete,
} from '../src/pages/api/admin/projects/[id]';
import { POST as adminPrjPublishPost } from '../src/pages/api/admin/projects/[id]/publish';
import { POST as adminPrjArchivePost } from '../src/pages/api/admin/projects/[id]/archive';
import {
  GET as adminPrjMediaGet,
  POST as adminPrjMediaPost,
} from '../src/pages/api/admin/projects/[id]/media/index';
import {
  PATCH as adminPrjMediaPatch,
  DELETE as adminPrjMediaDelete,
} from '../src/pages/api/admin/projects/[id]/media/[mediaId]';
import { GET as adminProdCatsGet, POST as adminProdCatsPost } from '../src/pages/api/admin/product-categories/index';
import { PATCH as adminProdCatPatch, DELETE as adminProdCatDelete } from '../src/pages/api/admin/product-categories/[id]';
import { GET as adminProdsGet, POST as adminProdsPost } from '../src/pages/api/admin/products/index';
import { GET as adminProdGet, PATCH as adminProdPatch, DELETE as adminProdDelete } from '../src/pages/api/admin/products/[id]';
import { POST as adminProdImgPost, DELETE as adminProdImgDelete } from '../src/pages/api/admin/products/[id]/images';
import { POST as adminProdPricePost } from '../src/pages/api/admin/products/[id]/price';
import { GET as adminCompatGet, DELETE as adminCompatDelete } from '../src/pages/api/admin/compatibility-rules/index';
import { GET as adminQuoteCfgGet, POST as adminQuoteCfgPost } from '../src/pages/api/admin/quotation-config/index';
import { GET as adminQuotesGet } from '../src/pages/api/admin/quotations/index';
import { GET as adminQuoteGet, PATCH as adminQuotePatch, DELETE as adminQuoteDelete } from '../src/pages/api/admin/quotations/[id]';
import { GET as adminQuotePdfGet } from '../src/pages/api/admin/quotations/[id]/pdf';
import { GET as adminQuoteExportGet } from '../src/pages/api/admin/quotations/export';
import { POST as publicQuotePost } from '../src/pages/api/quotations/index';
import { POST as publicQuoteValidatePost } from '../src/pages/api/quotations/validate';
import { GET as publicQuotePdfGet } from '../src/pages/api/quotations/pdf';
import { POST as trackRequestCodePost } from '../src/pages/api/tracking/request-code';
import { POST as trackVerifyPost } from '../src/pages/api/tracking/verify';
import { GET as trackSessionGet } from '../src/pages/api/tracking/session';
import {
  GET as adminTrackListGet,
} from '../src/pages/api/admin/tracking/index';
import { POST as adminTrackConvertPost } from '../src/pages/api/admin/tracking/convert-enquiry';
import {
  GET as adminTrackDetailGet,
  PATCH as adminTrackDetailPatch,
  DELETE as adminTrackDetailDelete,
} from '../src/pages/api/admin/tracking/[id]';
import { POST as adminTrackEstimatePost } from '../src/pages/api/admin/tracking/[id]/estimate';
import {
  POST as adminTrackMediaPost,
  PATCH as adminTrackMediaPatch,
  DELETE as adminTrackMediaDelete,
} from '../src/pages/api/admin/tracking/[id]/media';
import { POST as adminTrackRetryPost } from '../src/pages/api/admin/tracking/notifications/retry';

const makeJsonReq = (url: string, method: string, body: unknown, ip = '203.0.113.10') =>
  new Request(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });

describe('SEO endpoint outputs', () => {
  it('robots.txt blocks /admin/ and /api/ and exposes sitemap.xml', async () => {
    const res = await robotsGet({} as never);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Disallow: /admin/');
    expect(text).toContain('Disallow: /api/');
    expect(text).toContain('Sitemap: https://meera-solar.vercel.app/sitemap.xml');
  });

  it('sitemap.xml contains strictly the 8 canonical pages (zero doorway URLs)', async () => {
    const res = await sitemapGet({} as never);
    expect(res.status).toBe(200);
    const xml = await res.text();
    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([
      'https://meera-solar.vercel.app/',
      'https://meera-solar.vercel.app/about',
      'https://meera-solar.vercel.app/services',
      'https://meera-solar.vercel.app/products',
      'https://meera-solar.vercel.app/quote',
      'https://meera-solar.vercel.app/projects',
      'https://meera-solar.vercel.app/track-installation',
      'https://meera-solar.vercel.app/contact',
    ]);
    expect(xml).not.toContain('best-solar-energy-installation-company-in-');
  });
});

describe('Public enquiry API validation & security', () => {
  it('rejects invalid phone numbers with 400', async () => {
    const res = await enquiryPost({
      request: makeJsonReq(
        'http://localhost/api/enquiries',
        'POST',
        {
          name: 'Test User',
          phone: '12345',
          service_requested: 'Residential Solar Installation',
          message: 'Please call me back.',
        },
        '203.0.113.21'
      ),
    } as never);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.saved).toBe(false);
    expect(data.code).toBe('VALIDATION_ERROR');
  });

  it('rejects honeypot spam submissions with generic 400 (no oracle code)', async () => {
    const res = await enquiryPost({
      request: makeJsonReq(
        'http://localhost/api/enquiries',
        'POST',
        {
          name: 'Spam Bot',
          phone: '9876543210',
          service_requested: 'Residential Solar Installation',
          message: 'Buy links here',
          botcheck: 'filled-by-bot',
        },
        '203.0.113.22'
      ),
    } as never);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.saved).toBe(false);
    expect(data.code).toBeUndefined();
  });

  it('rejects impossibly fast automated submissions with 400', async () => {
    const res = await enquiryPost({
      request: makeJsonReq(
        'http://localhost/api/enquiries',
        'POST',
        {
          name: 'Fast Bot',
          phone: '9876543210',
          service_requested: 'Residential Solar Installation',
          message: 'Submitted in 50ms',
          form_started_at: Date.now() - 50,
        },
        '203.0.113.23'
      ),
    } as never);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('TOO_FAST');
  });

  it('returns truthful 503 DB_NOT_CONFIGURED when Supabase credentials are missing', async () => {
    const res = await enquiryPost({
      request: makeJsonReq(
        'http://localhost/api/enquiries',
        'POST',
        {
          name: 'Legit User',
          phone: '9876543210',
          service_requested: 'Residential Solar Installation',
          message: 'Checking rooftop solar near Shahganj Road.',
          form_started_at: Date.now() - 10_000,
        },
        '203.0.113.24'
      ),
    } as never);
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.saved).toBe(false);
    expect(data.code).toBe('DB_NOT_CONFIGURED');
  });
});

describe('Admin APIs reject unauthenticated requests (defense-in-depth)', () => {
  const unauthLocals = { admin: null };
  const fakeReq = new Request('http://localhost/api/admin/enquiries');

  it('returns 401 on every admin endpoint when locals.admin is null', async () => {
    const calls = [
      adminEnqGet({ locals: unauthLocals, request: fakeReq, url: new URL(fakeReq.url) } as never),
      adminEnqPatch({ locals: unauthLocals, request: fakeReq } as never),
      adminEnqDelete({ locals: unauthLocals, request: fakeReq, url: new URL(fakeReq.url) } as never),
      adminExportGet({ locals: unauthLocals, request: fakeReq, url: new URL(fakeReq.url) } as never),
      adminSvcGet({ locals: unauthLocals, request: fakeReq } as never),
      adminSvcPost({ locals: unauthLocals, request: fakeReq } as never),
      adminSvcDelete({ locals: unauthLocals, request: fakeReq, url: new URL(fakeReq.url) } as never),
      adminPrjDelete({ locals: unauthLocals, request: fakeReq, url: new URL(fakeReq.url) } as never),
      adminFaqDelete({ locals: unauthLocals, request: fakeReq, url: new URL(fakeReq.url) } as never),
      adminSettingsGet({ locals: unauthLocals, request: fakeReq } as never),
      adminSettingsPatch({ locals: unauthLocals, request: fakeReq } as never),
      adminMediaPost({ locals: unauthLocals, request: fakeReq } as never),
      adminMediaDelete({ locals: unauthLocals, request: fakeReq, url: new URL(fakeReq.url) } as never),
      updatePwPost({ locals: unauthLocals, request: fakeReq } as never),
    ];

    const responses = await Promise.all(calls);
    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it('returns 403 on ALL owner-only mutations when role is editor (admin), while allowing read access past RBAC', async () => {
    const editorLocals = {
      admin: {
        userId: '00000000-0000-4000-8000-000000000001',
        email: 'editor@example.com',
        fullName: 'Editor Admin',
        role: 'admin' as const,
      },
    };
    const req = new Request('https://meera-solar.vercel.app/api/admin/enquiries?id=00000000-0000-4000-8000-000000000002', {
      method: 'DELETE',
    });
    const ownerOnlyResponses = await Promise.all([
      adminSettingsPatch({ locals: editorLocals, request: req } as never),
      adminEnqDelete({ locals: editorLocals, request: req, url: new URL(req.url) } as never),
      adminSvcDelete({ locals: editorLocals, request: req, url: new URL(req.url) } as never),
      adminPrjDelete({ locals: editorLocals, request: req, url: new URL(req.url) } as never),
      adminFaqDelete({ locals: editorLocals, request: req, url: new URL(req.url) } as never),
      adminMediaDelete({ locals: editorLocals, request: req, url: new URL(req.url) } as never),
    ]);

    for (const res of ownerOnlyResponses) {
      expect(res.status).toBe(403);
    }

    // Read endpoints pass RBAC check for editor role (503 since unit test has no Supabase session/env)
    const readRes = await adminSvcGet({ locals: editorLocals, request: req } as never);
    expect([500, 503]).toContain(readRes.status);
  });

  it('rejects weak/short passwords on update-password and unconfigured/oversized logins', async () => {
    const adminLocals = {
      admin: {
        userId: '00000000-0000-4000-8000-000000000003',
        email: 'owner@example.com',
        fullName: 'Owner',
        role: 'owner' as const,
      },
    };
    const weakPwRes = await updatePwPost({
      locals: adminLocals,
      request: makeJsonReq('https://meera-solar.vercel.app/api/auth/update-password', 'POST', {
        password: 'short',
      }),
    } as never);
    expect(weakPwRes.status).toBe(400);

    const commonPwRes = await updatePwPost({
      locals: adminLocals,
      request: makeJsonReq('https://meera-solar.vercel.app/api/auth/update-password', 'POST', {
        password: 'password1234',
      }),
    } as never);
    expect(commonPwRes.status).toBe(400);

    const uncfgLoginRes = await loginPost({
      request: makeJsonReq('https://meera-solar.vercel.app/api/auth/login', 'POST', {
        email: 'test@example.com',
        password: 'x'.repeat(200),
      }),
    } as never);
    expect([400, 503]).toContain(uncfgLoginRes.status);
  });
});

describe('Feature 2 Project Showcase API security checks', () => {
  const unauthLocals = { admin: null };
  const editorLocals = {
    admin: {
      userId: '00000000-0000-4000-8000-000000000001',
      email: 'editor@example.com',
      fullName: 'Editor Admin',
      role: 'admin' as const,
    },
  };
  const req = new Request('https://meera-solar.vercel.app/api/admin/projects');
  const params = {
    id: '00000000-0000-4000-8000-000000000002',
    mediaId: '00000000-0000-4000-8000-000000000003',
  };

  it('rejects invalid project slug cleanly with 400', async () => {
    const res = await publicProjSlugGet({ params: { slug: 'INVALID SLUG!!' } } as never);
    expect(res.status).toBe(400);
  });

  it('returns 401 on all Project Showcase admin endpoints when unauthenticated', async () => {
    const calls = [
      adminPrjDetailGet({ locals: unauthLocals, request: req, params } as never),
      adminPrjDetailPatch({ locals: unauthLocals, request: req, params } as never),
      adminPrjDetailDelete({ locals: unauthLocals, request: req, params } as never),
      adminPrjPublishPost({ locals: unauthLocals, request: req, params } as never),
      adminPrjArchivePost({ locals: unauthLocals, request: req, params } as never),
      adminPrjMediaGet({ locals: unauthLocals, request: req, params } as never),
      adminPrjMediaPost({ locals: unauthLocals, request: req, params } as never),
      adminPrjMediaPatch({ locals: unauthLocals, request: req, params } as never),
      adminPrjMediaDelete({ locals: unauthLocals, request: req, params } as never),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(401);
    }
  });

  it('returns 403 for editor role on owner-only project/media deletions', async () => {
    const calls = [
      adminPrjDetailDelete({ locals: editorLocals, request: req, params } as never),
      adminPrjMediaDelete({ locals: editorLocals, request: req, params } as never),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(403);
    }
  });
});

describe('Feature 1 Product & Quotation API security checks', () => {
  const unauthLocals = { admin: null };
  const editorLocals = {
    admin: {
      userId: '00000000-0000-4000-8000-000000000001',
      email: 'editor@example.com',
      fullName: 'Editor Admin',
      role: 'admin' as const,
    },
  };
  const req = new Request('https://meera-solar.vercel.app/api/admin/products');
  const params = { id: '00000000-0000-4000-8000-000000000002' };

  it('returns 401 on all new admin product/quotation APIs when unauthenticated', async () => {
    const calls = [
      adminProdCatsGet({ locals: unauthLocals, request: req } as never),
      adminProdCatsPost({ locals: unauthLocals, request: req } as never),
      adminProdCatPatch({ locals: unauthLocals, request: req, params } as never),
      adminProdCatDelete({ locals: unauthLocals, request: req, params } as never),
      adminProdsGet({ locals: unauthLocals, request: req, url: new URL(req.url) } as never),
      adminProdsPost({ locals: unauthLocals, request: req } as never),
      adminProdGet({ locals: unauthLocals, request: req, params } as never),
      adminProdPatch({ locals: unauthLocals, request: req, params } as never),
      adminProdDelete({ locals: unauthLocals, request: req, params } as never),
      adminProdImgPost({ locals: unauthLocals, request: req, params } as never),
      adminProdImgDelete({ locals: unauthLocals, request: req, url: new URL(req.url), params } as never),
      adminProdPricePost({ locals: unauthLocals, request: req, params } as never),
      adminCompatGet({ locals: unauthLocals, request: req } as never),
      adminCompatDelete({ locals: unauthLocals, request: req, url: new URL(req.url) } as never),
      adminQuoteCfgGet({ locals: unauthLocals, request: req } as never),
      adminQuoteCfgPost({ locals: unauthLocals, request: req } as never),
      adminQuotesGet({ locals: unauthLocals, request: req, url: new URL(req.url) } as never),
      adminQuoteGet({ locals: unauthLocals, request: req, params } as never),
      adminQuotePatch({ locals: unauthLocals, request: req, params } as never),
      adminQuoteDelete({ locals: unauthLocals, request: req, params } as never),
      adminQuotePdfGet({ locals: unauthLocals, request: req, url: new URL(req.url), params } as never),
      adminQuoteExportGet({ locals: unauthLocals, request: req, url: new URL(req.url) } as never),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(401);
    }
  });

  it('returns 403 for editor role on owner-only catalog/quotation mutations', async () => {
    const ownerCalls = [
      adminProdCatDelete({ locals: editorLocals, request: req, params } as never),
      adminProdDelete({ locals: editorLocals, request: req, params } as never),
      adminCompatDelete({ locals: editorLocals, request: req, url: new URL(req.url) } as never),
      adminQuoteCfgPost({ locals: editorLocals, request: req } as never),
      adminQuoteDelete({ locals: editorLocals, request: req, params } as never),
    ];
    for (const res of await Promise.all(ownerCalls)) {
      expect(res.status).toBe(403);
    }
  });

  it('rejects public quotation validation/submission abuse and missing PDF tokens', async () => {
    const badValidate = await publicQuoteValidatePost({
      request: makeJsonReq('http://localhost/api/quotations/validate', 'POST', { items: [] }, '203.0.113.50'),
    } as never);
    expect(badValidate.status).toBe(400);

    const botSubmit = await publicQuotePost({
      request: makeJsonReq(
        'http://localhost/api/quotations',
        'POST',
        {
          customer_name: 'Bot',
          customer_phone: '9876543210',
          customer_address: 'Some street 123',
          customer_city: 'Jaunpur',
          customer_state: 'Uttar Pradesh',
          customer_pincode: '222001',
          items: [{ product_id: '00000000-0000-4000-8000-000000000009', quantity: 1 }],
          botcheck: 'spam',
        },
        '203.0.113.51'
      ),
    } as never);
    expect(botSubmit.status).toBe(400);

    const uncfgSubmit = await publicQuotePost({
      request: makeJsonReq(
        'http://localhost/api/quotations',
        'POST',
        {
          customer_name: 'Legit User',
          customer_phone: '9876543210',
          customer_address: 'Near Shahganj Road',
          customer_city: 'Jaunpur',
          customer_state: 'Uttar Pradesh',
          customer_pincode: '222001',
          items: [{ product_id: '00000000-0000-4000-8000-000000000009', quantity: 2 }],
          form_started_at: Date.now() - 10_000,
        },
        '203.0.113.52'
      ),
    } as never);
    expect(uncfgSubmit.status).toBe(503);

    const missingTokenPdf = await publicQuotePdfGet({
      url: new URL('http://localhost/api/quotations/pdf?number=MS-QTN-2027-000001'),
      request: new Request('http://localhost/api/quotations/pdf?number=MS-QTN-2027-000001'),
    } as never);
    expect(missingTokenPdf.status).toBe(401);
  });
});

describe('Feature 3 Installation Tracking API security checks', () => {
  const unauthLocals = { admin: null };
  const editorLocals = {
    admin: {
      userId: '00000000-0000-4000-8000-000000000001',
      email: 'editor@example.com',
      fullName: 'Editor Admin',
      role: 'admin' as const,
    },
  };
  const emptyCookies = { get: () => undefined, set: () => undefined, delete: () => undefined };
  const req = new Request('https://meera-solar.vercel.app/api/admin/tracking');
  const params = { id: '00000000-0000-4000-8000-000000000002' };

  it('denies tracking session access without cookie even if tracking_id/project_id are spoofed in query', async () => {
    const res = await trackSessionGet({
      cookies: emptyCookies,
      request: new Request(
        'https://meera-solar.vercel.app/api/tracking/session?tracking_id=MS-ABCD-EFGH-2345&project_id=00000000-0000-4000-8000-000000000002&customer_id=123',
        { headers: { 'x-forwarded-for': '203.0.113.80' } }
      ),
    } as never);
    expect(res.status).toBe(401);
  });

  it('validates tracking verification payloads and enforces rate limiting on request-code', async () => {
    const badTid = await trackRequestCodePost({
      request: makeJsonReq(
        'https://meera-solar.vercel.app/api/tracking/request-code',
        'POST',
        { tracking_id: 'BAD-ID', contact: '9876543210' },
        '203.0.113.81'
      ),
    } as never);
    expect(badTid.status).toBe(400);

    const badOtp = await trackVerifyPost({
      request: makeJsonReq(
        'https://meera-solar.vercel.app/api/tracking/verify',
        'POST',
        { tracking_id: 'MS-ABCD-EFGH-2345', contact: '9876543210', code: '12' },
        '203.0.113.82'
      ),
      cookies: emptyCookies,
    } as never);
    expect(badOtp.status).toBe(400);

    const validUnconfigured = await trackVerifyPost({
      request: makeJsonReq(
        'https://meera-solar.vercel.app/api/tracking/verify',
        'POST',
        { tracking_id: 'MS-ABCD-EFGH-2345', contact: '9876543210', code: '123456' },
        '203.0.113.83'
      ),
      cookies: emptyCookies,
    } as never);
    expect(validUnconfigured.status).toBe(503);

    let got429 = false;
    for (let i = 0; i < 8; i += 1) {
      const r = await trackRequestCodePost({
        request: makeJsonReq(
          'https://meera-solar.vercel.app/api/tracking/request-code',
          'POST',
          { tracking_id: 'MS-ABCD-EFGH-2345', contact: '9876543210' },
          '203.0.113.89'
        ),
      } as never);
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });

  it('returns 401 on all admin tracking APIs when unauthenticated', async () => {
    const calls = [
      adminTrackListGet({ locals: unauthLocals, request: req, url: new URL(req.url) } as never),
      adminTrackConvertPost({ locals: unauthLocals, request: req } as never),
      adminTrackDetailGet({ locals: unauthLocals, request: req, params } as never),
      adminTrackDetailPatch({ locals: unauthLocals, request: req, params } as never),
      adminTrackDetailDelete({ locals: unauthLocals, request: req, params } as never),
      adminTrackEstimatePost({ locals: unauthLocals, request: req, params } as never),
      adminTrackMediaPost({ locals: unauthLocals, request: req, params } as never),
      adminTrackMediaPatch({ locals: unauthLocals, request: req, params } as never),
      adminTrackMediaDelete({ locals: unauthLocals, request: req, url: new URL(req.url), params } as never),
      adminTrackRetryPost({ locals: unauthLocals, request: req } as never),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(401);
    }
  });

  it('returns 403 for editor role on owner-only tracking/media deletions', async () => {
    const calls = [
      adminTrackDetailDelete({ locals: editorLocals, request: req, params } as never),
      adminTrackMediaDelete({
        locals: editorLocals,
        request: req,
        url: new URL('https://meera-solar.vercel.app/api/admin/tracking/x/media?mediaId=00000000-0000-4000-8000-000000000003'),
        params,
      } as never),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(403);
    }
  });
});
