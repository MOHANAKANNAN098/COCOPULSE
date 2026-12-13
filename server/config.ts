import 'dotenv/config';

export const DEFAULT_SUPABASE_URL = 'https://blkchxzzvqbvoiaspvhm.supabase.co';

export function normalizeSupabaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_SUPABASE_URL;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // fall through to regex fallback
  }
  return cleaned.replace(/\/rest\/v1.*$/i, '') || DEFAULT_SUPABASE_URL;
}

export type SupabaseKeyKind =
  | 'sb_secret'
  | 'service_role_jwt'
  | 'sb_publishable'
  | 'anon_jwt'
  | 'unknown'
  | 'missing';

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim().replace(/^["']|["']$/g, '').trim();
  // Handle accidentally pasted labels like "Secret key : sb_secret_..." or "Service role key: eyJ..."
  if (/^[a-zA-Z0-9 _-]{1,32}\s*:\s*/.test(val) && !val.startsWith('http://') && !val.startsWith('https://')) {
    val = val.replace(/^[a-zA-Z0-9 _-]{1,32}\s*:\s*/, '').trim();
  }
  return val;
}

export function classifySupabaseKey(key: string): SupabaseKeyKind {
  if (!key) return 'missing';
  if (key.startsWith('sb_secret_')) return 'sb_secret';
  if (key.startsWith('sb_publishable_')) return 'sb_publishable';
  const parts = key.split('.');
  if (parts.length === 3 && parts[0].startsWith('eyJ')) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        role?: string;
      };
      if (payload.role === 'service_role') return 'service_role_jwt';
      if (payload.role === 'anon') return 'anon_jwt';
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

function isPrivilegedKey(kind: SupabaseKeyKind): boolean {
  return kind === 'sb_secret' || kind === 'service_role_jwt';
}

function isPublicKey(kind: SupabaseKeyKind): boolean {
  return kind === 'sb_publishable' || kind === 'anon_jwt';
}

export function getServerConfig() {
  const rawUrl =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL;
  const supabaseUrl = normalizeSupabaseUrl(rawUrl);

  const serverSecretCandidates = [
    cleanEnvValue(process.env.SUPABASE_SECRET_KEY),
    cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY),
    cleanEnvValue(process.env.SUPABASE_PUBLISHABLE_KEY),
    cleanEnvValue(process.env.SUPABASE_ANON_KEY),
  ].filter(Boolean);

  const publicCandidates = [
    cleanEnvValue(process.env.SUPABASE_PUBLISHABLE_KEY),
    cleanEnvValue(process.env.SUPABASE_ANON_KEY),
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    cleanEnvValue(process.env.VITE_SUPABASE_PUBLISHABLE_KEY),
    cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY),
  ].filter(Boolean);

  // Pick a genuine privileged key (preferring service_role JWT or sb_secret_)
  const supabaseSecretKey =
    serverSecretCandidates.find((k) => classifySupabaseKey(k) === 'service_role_jwt') ||
    serverSecretCandidates.find((k) => classifySupabaseKey(k) === 'sb_secret') ||
    cleanEnvValue(process.env.SUPABASE_SECRET_KEY) ||
    cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);

  // Pick a genuine public key (sb_publishable_ or anon JWT)
  const supabasePublishableKey =
    publicCandidates.find((k) => isPublicKey(classifySupabaseKey(k))) ||
    publicCandidates[0] ||
    '';

  const secretKeyKind = classifySupabaseKey(supabaseSecretKey);
  const publishableKeyKind = classifySupabaseKey(supabasePublishableKey);

  const geminiApiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  const yoloEndpoint = cleanEnvValue(process.env.YOLO_INFERENCE_ENDPOINT);
  const superAdminEmail = cleanEnvValue(process.env.SUPER_ADMIN_EMAIL).toLowerCase();
  const superAdminPassword = cleanEnvValue(process.env.SUPER_ADMIN_PASSWORD);

  const supabaseAuthAvailable = Boolean(
    supabaseUrl && supabasePublishableKey && isPublicKey(publishableKeyKind),
  );

  const supabaseConnected = Boolean(
    supabaseAuthAvailable && supabaseSecretKey && isPrivilegedKey(secretKeyKind),
  );

  return {
    port: Number(process.env.PORT || 3000),
    isVercel: Boolean(process.env.VERCEL),
    supabaseUrl,
    supabasePublishableKey,
    supabaseSecretKey,
    secretKeyKind,
    publishableKeyKind,
    supabaseAuthAvailable,
    supabaseConnected,
    geminiApiKey,
    geminiConfigured: Boolean(geminiApiKey),
    yoloEndpoint,
    customYoloConfigured: Boolean(yoloEndpoint),
    superAdminEmail,
    superAdminPassword,
  };
}

export const STORAGE_BUCKETS = [
  'farmer-photos',
  'farm-photos',
  'coconut-detection-images',
  'harvest-verification',
  'receipts',
  'reports',
  'documents',
] as const;

export type StorageBucketName = (typeof STORAGE_BUCKETS)[number];

export function bucketForCategory(category: string): StorageBucketName {
  switch (category) {
    case 'farmer_photo':
      return 'farmer-photos';
    case 'farm_photo':
      return 'farm-photos';
    case 'coconut_detection':
      return 'coconut-detection-images';
    case 'harvest_verification':
      return 'harvest-verification';
    case 'receipt':
      return 'receipts';
    case 'report':
      return 'reports';
    default:
      return 'documents';
  }
}
