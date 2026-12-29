/**
 * One-time administrator bootstrap script for Meera Enterprises (Solar).
 *
 * Usage (reads strictly from environment variables; NEVER hardcode credentials):
 *   PUBLIC_SUPABASE_URL=... \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   ADMIN_EMAIL=owner@example.com \
 *   ADMIN_PASSWORD='StrongUniquePassword123!' \
 *   ADMIN_FULL_NAME='Owner Name' \
 *   ADMIN_ROLE=owner \
 *   pnpm create-admin
 */

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.PUBLIC_SUPABASE_URL?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const fullName = (process.env.ADMIN_FULL_NAME || 'Site Administrator').trim();
const role = process.env.ADMIN_ROLE === 'owner' ? 'owner' : 'admin';

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

if (!supabaseUrl || !serviceRoleKey) {
  fail('PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
}
if (!email || !email.includes('@')) {
  fail('A valid ADMIN_EMAIL is required.');
}
if (!password || password.length < 12) {
  fail('ADMIN_PASSWORD must be at least 12 characters long.');
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: listData, error: listError } = await supabase.auth.admin.listUsers({
  page: 1,
  perPage: 1000,
});
if (listError) {
  fail(`Failed to query auth users: ${listError.message}`);
}

let user = listData.users.find((u) => u.email?.toLowerCase() === email);

if (!user) {
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !created.user) {
    fail(`Failed to create auth user: ${createError?.message || 'Unknown error'}`);
  }
  user = created.user;
  console.log(`Created auth user for ${email} (${user.id}).`);
} else {
  const { error: updateError } = await supabase.auth.admin.updateUserById(user.id, {
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (updateError) {
    fail(`Failed to update existing auth user password: ${updateError.message}`);
  }
  console.log(`Updated existing auth user ${email} (${user.id}).`);
}

const { error: upsertError } = await supabase.from('admin_users').upsert(
  {
    user_id: user.id,
    email,
    full_name: fullName,
    role,
    is_active: true,
  },
  { onConflict: 'user_id' }
);

if (upsertError) {
  fail(`Failed to add user to public.admin_users: ${upsertError.message}`);
}

console.log(`Successfully granted active '${role}' admin access to ${email}.`);
