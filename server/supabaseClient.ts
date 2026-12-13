import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getServerConfig } from './config.ts';

let anonClient: SupabaseClient | null = null;
let anonCacheKey = '';
let adminClient: SupabaseClient | null = null;
let adminCacheKey = '';

export function getSupabaseAnonClient(): SupabaseClient | null {
  const { supabaseUrl, supabasePublishableKey, supabaseAuthAvailable } = getServerConfig();
  if (!supabaseAuthAvailable) return null;
  const cacheKey = `${supabaseUrl}|${supabasePublishableKey.slice(0, 16)}`;
  if (!anonClient || anonCacheKey !== cacheKey) {
    anonClient = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    anonCacheKey = cacheKey;
  }
  return anonClient;
}

export function createSupabaseUserClient(accessToken: string): SupabaseClient | null {
  const { supabaseUrl, supabasePublishableKey, supabaseAuthAvailable } = getServerConfig();
  if (!supabaseAuthAvailable || !accessToken) return null;
  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Privileged server-side Supabase client using SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY.
 * MUST ONLY be called after verifying caller authentication & trusted database role.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const { supabaseUrl, supabaseSecretKey, supabaseConnected } = getServerConfig();
  if (!supabaseConnected) return null;
  const cacheKey = `${supabaseUrl}|${supabaseSecretKey.slice(0, 16)}`;
  if (!adminClient || adminCacheKey !== cacheKey) {
    adminClient = createClient(supabaseUrl, supabaseSecretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    adminCacheKey = cacheKey;
  }
  return adminClient;
}

export async function checkSupabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  url: string;
  schemaReady: boolean;
  bucketsReady: string[];
  message: string;
}> {
  const cfg = getServerConfig();
  if (!cfg.supabaseConnected) {
    return {
      configured: false,
      connected: false,
      url: cfg.supabaseUrl,
      schemaReady: false,
      bucketsReady: [],
      message:
        'SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY are not set in server environment secrets. Running persistent local server fallback until configured.',
    };
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      configured: false,
      connected: false,
      url: cfg.supabaseUrl,
      schemaReady: false,
      bucketsReady: [],
      message: 'Unable to initialize Supabase client.',
    };
  }

  try {
    const { error: profileErr } = await admin.from('profiles').select('id').limit(1);
    const { data: buckets, error: bucketErr } = await admin.storage.listBuckets();
    const bucketNames = (buckets || []).map((b) => b.name);

    if (profileErr) {
      return {
        configured: true,
        connected: true,
        url: cfg.supabaseUrl,
        schemaReady: false,
        bucketsReady: bucketNames,
        message: `Connected to Supabase, but schema migration is pending (${profileErr.message}). Run supabase/schema.sql in Supabase SQL Editor.`,
      };
    }

    return {
      configured: true,
      connected: true,
      url: cfg.supabaseUrl,
      schemaReady: true,
      bucketsReady: bucketErr ? [] : bucketNames,
      message: bucketErr
        ? `Connected to Supabase, but privileged Storage access failed (${bucketErr.message}). Check SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY.`
        : 'Connected to Supabase PostgreSQL, Auth, and Storage.',
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      url: cfg.supabaseUrl,
      schemaReady: false,
      bucketsReady: [],
      message: err instanceof Error ? err.message : 'Supabase connection error.',
    };
  }
}
