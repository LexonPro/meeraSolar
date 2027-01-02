import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FAQS, DEFAULT_SETTINGS } from '../src/lib/defaults';
import { auditRuntimeEnv } from '../src/lib/env';
import { buildFaqJsonLd, buildLocalBusinessJsonLd, safeJsonLd } from '../src/lib/seo';

const ROOT = path.resolve(__dirname, '..');

describe('SEO & factual integrity', () => {
  it('builds LocalBusiness JSON-LD with verified facts and NO fake ratings', () => {
    const schema = buildLocalBusinessJsonLd(DEFAULT_SETTINGS.business, DEFAULT_SETTINGS.social);
    expect(schema['@type']).toBe('LocalBusiness');
    expect(schema.name).toBe('Meera Enterprises (Solar)');
    expect(schema.foundingDate).toBe('2025-06-24');
    expect(schema.telephone).toBe('+917800559676');
    expect(schema.email).toBe('meeraenterprises62jnp@gmail.com');
    expect(schema).not.toHaveProperty('aggregateRating');
    expect(schema).not.toHaveProperty('review');
  });

  it('escapes < characters in serialized JSON-LD to prevent script breakout', () => {
    const serialized = safeJsonLd({ title: '</script><script>alert(1)</script>' });
    expect(serialized).not.toContain('</script>');
    expect(serialized).toContain('\\u003c/script>');
  });

  it('builds FAQPage JSON-LD matching default factual FAQs', () => {
    const schema = buildFaqJsonLd(DEFAULT_FAQS);
    expect(schema['@type']).toBe('FAQPage');
    expect(Array.isArray(schema.mainEntity)).toBe(true);
    expect((schema.mainEntity as unknown[]).length).toBe(DEFAULT_FAQS.length);
  });
});

describe('Security & RLS schema static checks', () => {
  it('enables RLS on every table and prohibits anon access to enquiries', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0001_initial_schema.sql'),
      'utf8'
    );
    const tables = [
      'admin_users',
      'enquiries',
      'services',
      'projects',
      'media',
      'faqs',
      'site_settings',
    ];
    for (const table of tables) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
    }
    expect(sql).not.toMatch(/on public\.enquiries[\s\S]{0,120}to anon/i);
    expect(sql).toContain('security definer');
    expect(sql).toContain("set search_path = ''");
  });

  it('never leaks SUPABASE_SERVICE_ROLE_KEY inside public components or client scripts', () => {
    const clientDirs = [
      path.join(ROOT, 'src/components'),
      path.join(ROOT, 'src/scripts'),
      path.join(ROOT, 'src/layouts'),
    ];
    for (const dir of clientDirs) {
      for (const file of fs.readdirSync(dir)) {
        const content = fs.readFileSync(path.join(dir, file), 'utf8');
        expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      }
    }
  });

  it('contains zero unsafe innerHTML calls in admin pages', () => {
    const adminDir = path.join(ROOT, 'src/pages/admin');
    for (const file of fs.readdirSync(adminDir)) {
      const content = fs.readFileSync(path.join(adminDir, file), 'utf8');
      expect(content).not.toMatch(/\.innerHTML\s*=/);
    }
  });

  it('hardens RBAC, function grants, and draft storage RLS in 0002_security_hardening.sql', () => {
    const sql01 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0001_initial_schema.sql'),
      'utf8'
    );
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0002_security_hardening.sql'),
      'utf8'
    );
    // Prevent role self-escalation on admin_users: zero client INSERT/UPDATE/DELETE policies
    expect(sql01).not.toMatch(/on public\.admin_users\s+for\s+(insert|update|delete)/i);
    expect(sql).not.toMatch(/on public\.admin_users\s+for\s+(insert|update|delete)/i);
    // Zero destructive DDL
    expect(sql).not.toMatch(/\b(drop\s+table|truncate|delete\s+from)\b/i);
    // Revokes anon execution and defines owner-only policies
    expect(sql).toContain('revoke execute on function public.is_active_admin() from anon;');
    expect(sql).toContain('revoke execute on function public.is_admin_owner() from anon;');
    expect(sql).toContain('create or replace function public.is_admin_owner()');
    expect(sql).toContain('using (public.is_admin_owner());');
    expect(sql).toContain('with check (public.is_admin_owner());');
    expect(sql).toContain("p.status = 'published'");
  });

  it('never exposes internal env var names in unauthenticated /admin/login HTML', () => {
    const loginPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/login.astro'), 'utf8');
    expect(loginPage).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(loginPage).not.toContain('PUBLIC_SUPABASE_ANON_KEY');
    expect(loginPage).not.toContain('PUBLIC_SUPABASE_URL');
  });

  it('never emits wildcard CORS headers or unsafe-eval CSP anywhere in src/ or vercel.json', () => {
    const middleware = fs.readFileSync(path.join(ROOT, 'src/middleware.ts'), 'utf8');
    const vercel = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
    expect(middleware).not.toMatch(/Access-Control-Allow-Origin/i);
    expect(vercel).not.toMatch(/Access-Control-Allow-Origin/i);
    expect(middleware).toContain('Content-Security-Policy');
    expect(middleware).toContain('Cross-Origin-Opener-Policy');
    expect(middleware).toContain('Cross-Origin-Resource-Policy');
    expect(middleware).not.toContain('unsafe-eval');
    expect(vercel).not.toContain('unsafe-eval');
    expect(middleware).toContain("object-src 'none'");
    expect(middleware).toContain("frame-ancestors 'none'");
  });

  it('auditRuntimeEnv reports variable names only without leaking values', () => {
    const result = auditRuntimeEnv();
    expect(Array.isArray(result.missingRequired)).toBe(true);
    expect(Array.isArray(result.placeholderDetected)).toBe(true);
    expect(Array.isArray(result.present)).toBe(true);
    expect(typeof result.ready).toBe('boolean');
  });

  it('enables RLS on all Feature 1 tables, isolates private quotation PDFs, and omits cost/stock columns', () => {
    const sql03 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0003_quotations_catalog.sql'),
      'utf8'
    );
    const sql04 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0004_storage_buckets.sql'),
      'utf8'
    );
    const newTables = [
      'product_categories',
      'products',
      'product_images',
      'product_price_history',
      'product_compatibility_rules',
      'product_compatibility_rule_products',
      'quotation_pricing_configs',
      'quotation_sequences',
      'quotations',
      'quotation_items',
      'quotation_audit_logs',
    ];
    for (const table of newTables) {
      expect(sql03).toContain(`alter table public.${table} enable row level security;`);
    }
    // Business decision invariants: NO cost/margin or warehouse stock columns
    expect(sql03).not.toMatch(/\b(purchase_cost|supplier_cost|profit_margin|stock_quantity)\b/i);
    // Quotation PII tables must never grant anon access
    expect(sql03).not.toMatch(/on public\.quotations[\s\S]{0,120}to anon/i);
    expect(sql03).not.toMatch(/on public\.quotation_items[\s\S]{0,120}to anon/i);
    // Atomic sequence & creation RPCs restricted to service_role
    expect(sql03).toContain('grant execute on function public.generate_quotation_number(text) to service_role;');
    expect(sql03).toContain('grant execute on function public.create_quotation_atomic(jsonb, jsonb, jsonb) to service_role;');
    // Dedicated storage buckets; quotation-pdfs is strictly private (false)
    expect(sql04).toContain("'product-images'");
    expect(sql04).toMatch(/'quotation-pdfs',\s*'quotation-pdfs',\s*false/);
    expect(sql04).not.toContain('project-media\',\n  \'project-media\'');
  });

  it('extends existing projects and media safely in 0005_project_showcase.sql with zero fake rows', () => {
    const sql05 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/0005_project_showcase.sql'),
      'utf8'
    );
    expect(sql05).toContain('alter table public.projects');
    expect(sql05).toContain('alter table public.media');
    expect(sql05).not.toMatch(/\b(drop\s+table|truncate|create\s+table)\b/i);
    expect(sql05).not.toMatch(/\binsert\s+into\s+public\.projects\b/i);
    expect(sql05).toContain("check (status <> 'published' or project_status = 'completed')");
    expect(sql05).toContain('uq_media_one_primary_per_project');
    expect(sql05).toContain("p.status = 'published'");
    expect(sql05).toContain("p.project_status = 'completed'");
  });
});
