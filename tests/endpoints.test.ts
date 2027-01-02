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

  it('sitemap.xml contains strictly the 5 canonical pages (zero doorway URLs)', async () => {
    const res = await sitemapGet({} as never);
    expect(res.status).toBe(200);
    const xml = await res.text();
    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([
      'https://meera-solar.vercel.app/',
      'https://meera-solar.vercel.app/about',
      'https://meera-solar.vercel.app/services',
      'https://meera-solar.vercel.app/projects',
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
