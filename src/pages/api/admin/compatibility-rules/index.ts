import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { fetchActiveCompatibilityRules } from '../../../../lib/catalog-data';
import { compatibilityRuleInputSchema } from '../../../../lib/catalog-validation';
import { createSupabaseServerClient } from '../../../../lib/supabase';

export const GET: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('product_compatibility_rules')
    .select(
      'id, name, description, rule_type, rule_config, severity, is_active, display_order, created_at, updated_at, product_compatibility_rule_products(product_id, role)'
    )
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    // Fallback helper check if needed
    const activeOnly = await fetchActiveCompatibilityRules(supabase);
    if (activeOnly.length === 0) {
      return jsonResponse({ error: 'Failed to load compatibility rules.' }, 500);
    }
    return jsonResponse({ items: activeOnly });
  }

  return jsonResponse({
    items: (data ?? []).map((row) => ({
      ...row,
      product_links: Array.isArray(row.product_compatibility_rule_products)
        ? row.product_compatibility_rule_products
        : [],
    })),
  });
};

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 32 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = compatibilityRuleInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid compatibility rule.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const d = parsed.data;
  const { data: created, error } = await supabase
    .from('product_compatibility_rules')
    .insert({
      name: d.name,
      description: d.description,
      rule_type: d.rule_type,
      rule_config: d.rule_config,
      severity: d.severity,
      is_active: d.is_active,
      display_order: d.display_order,
      created_by: admin.userId,
      updated_by: admin.userId,
    })
    .select('*')
    .single();

  if (error || !created) {
    return jsonResponse({ error: 'Failed to create compatibility rule.' }, 500);
  }

  if (d.product_links.length > 0) {
    const linkRows = d.product_links.map((l) => ({
      rule_id: created.id,
      product_id: l.product_id,
      role: l.role,
    }));
    const { error: linkErr } = await supabase
      .from('product_compatibility_rule_products')
      .insert(linkRows);
    if (linkErr) {
      await supabase.from('product_compatibility_rules').delete().eq('id', created.id);
      return jsonResponse({ error: 'One or more linked products do not exist.' }, 400);
    }
  }

  return jsonResponse({ item: { ...created, product_links: d.product_links } }, 201);
};

export const PATCH: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 32 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const idCheck = uuidSchema.safeParse(rawBody.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid rule ID is required.' }, 400);

  const parsed = compatibilityRuleInputSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid rule update data.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { product_links, ...rest } = parsed.data;
  const updates: Record<string, unknown> = { updated_by: admin.userId };
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined) updates[k] = v;
  }

  const { data: updated, error } = await supabase
    .from('product_compatibility_rules')
    .update(updates)
    .eq('id', idCheck.data)
    .select('*')
    .maybeSingle();

  if (error || !updated) return jsonResponse({ error: 'Rule not found or update failed.' }, 404);

  if (product_links !== undefined) {
    await supabase
      .from('product_compatibility_rule_products')
      .delete()
      .eq('rule_id', idCheck.data);
    if (product_links.length > 0) {
      await supabase.from('product_compatibility_rule_products').insert(
        product_links.map((l) => ({
          rule_id: idCheck.data,
          product_id: l.product_id,
          role: l.role,
        }))
      );
    }
  }

  return jsonResponse({ item: { ...updated, product_links: product_links ?? [] } });
};

export const DELETE: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  let rawId = url.searchParams.get('id');
  if (!rawId) {
    const body = await parseJsonBody(request, 4 * 1024);
    if (body && typeof body.id === 'string') rawId = body.id;
  }
  const idCheck = uuidSchema.safeParse(rawId);
  if (!idCheck.success) return jsonResponse({ error: 'Valid rule ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: deleted, error } = await supabase
    .from('product_compatibility_rules')
    .delete()
    .eq('id', idCheck.data)
    .select('id');

  if (error) return jsonResponse({ error: 'Failed to delete rule.' }, 500);
  if (!deleted || deleted.length === 0) return jsonResponse({ error: 'Rule not found.' }, 404);
  return jsonResponse({ deleted: true, id: idCheck.data });
};
