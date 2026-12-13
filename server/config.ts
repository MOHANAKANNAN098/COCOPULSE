import 'dotenv/config';

export const DEFAULT_SUPABASE_URL = 'https://blkchxzzvqbvoiaspvhm.supabase.co';

export function normalizeSupabaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_SUPABASE_URL;
  return cleaned.replace(/\/rest\/v1$/i, '');
}

export function getServerConfig() {
  const rawUrl =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL;
  const supabaseUrl = normalizeSupabaseUrl(rawUrl);

  const supabasePublishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const supabaseSecretKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();

  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const yoloEndpoint = (process.env.YOLO_INFERENCE_ENDPOINT || '').trim();
  const superAdminEmail = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();

  const supabaseConnected = Boolean(
    supabaseUrl && supabasePublishableKey && supabaseSecretKey,
  );

  return {
    port: Number(process.env.PORT || 3000),
    isVercel: Boolean(process.env.VERCEL),
    supabaseUrl,
    supabasePublishableKey,
    supabaseSecretKey,
    supabaseConnected,
    geminiApiKey,
    geminiConfigured: Boolean(geminiApiKey),
    yoloEndpoint,
    customYoloConfigured: Boolean(yoloEndpoint),
    superAdminEmail,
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
