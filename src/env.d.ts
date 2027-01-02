/// <reference types="astro/client" />

declare namespace App {
  interface AdminSession {
    userId: string;
    email: string;
    fullName: string;
    role: 'owner' | 'admin';
  }

  interface Locals {
    admin: AdminSession | null;
  }
}

interface ImportMetaEnv {
  readonly PUBLIC_SITE_URL?: string;
  readonly PUBLIC_WEB3FORMS_ACCESS_KEY?: string;
  readonly PUBLIC_SUPABASE_URL?: string;
  readonly PUBLIC_SUPABASE_ANON_KEY?: string;
  readonly PUBLIC_MAP_QUERY?: string;
  readonly SUPABASE_SERVICE_ROLE_KEY?: string;
  readonly SUPABASE_STORAGE_BUCKET?: string;
  readonly RESEND_API_KEY?: string;
  readonly NOTIFICATION_FROM_EMAIL?: string;
  readonly WHATSAPP_API_URL?: string;
  readonly WHATSAPP_API_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
