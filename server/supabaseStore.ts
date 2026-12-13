import crypto from 'node:crypto';
import path from 'node:path';
import type {
  AccountStatus,
  AdminDashboardData,
  AlertRecord,
  AuditLogRecord,
  BrokerRecord,
  CountLog,
  DashboardData,
  DeviceEvent,
  Farm,
  Farmer,
  HarvestingSession,
  MediaFileRecord,
  PaymentRecord,
  ReportData,
  User,
  UserRole,
} from '../src/types/index.ts';
import { bucketForCategory, getServerConfig } from './config.ts';
import { StoreError } from './fallbackStore.ts';
import {
  createSupabaseUserClient,
  getSupabaseAdminClient,
  getSupabaseAnonClient,
} from './supabaseClient.ts';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function requireAdminClient() {
  const client = getSupabaseAdminClient();
  if (!client) throw new StoreError('Supabase server client is not configured.', 503);
  return client;
}

function requireAnonClient() {
  const client = getSupabaseAnonClient();
  if (!client) throw new StoreError('Supabase publishable client is not configured.', 503);
  return client;
}

function mapProfileToUser(row: Record<string, unknown>): User {
  return {
    id: String(row.id),
    name: String(row.full_name || row.name || ''),
    email: String(row.email || ''),
    role: row.role === 'super_admin' ? 'super_admin' : 'broker',
    account_status:
      row.account_status === 'suspended' || row.account_status === 'archived'
        ? row.account_status
        : 'active',
    business_name: String(row.business_name || 'COCOPULSE Trading Co.'),
    mobile: String(row.phone || row.mobile || ''),
    address: String(row.address || ''),
    currency: String(row.currency || 'INR'),
    default_rate: Number(row.default_rate || 15),
    language: row.language === 'ta' ? 'ta' : 'en',
    theme: row.theme === 'dark' ? 'dark' : 'light',
    device_api_key_prefix: row.device_api_key_prefix ? String(row.device_api_key_prefix) : null,
    created_at: String(row.created_at || new Date().toISOString()),
  };
}

async function writeAuditLog(
  user: Pick<User, 'id' | 'role'> | null,
  brokerId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  description: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const admin = requireAdminClient();
  await admin.from('audit_logs').insert({
    user_id: user?.id || null,
    user_role: user?.role || 'system',
    broker_id: brokerId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    description,
    metadata,
  });
}

function computeDateRange(range: string, customFrom?: string, customTo?: string): { from: string; to: string } {
  const now = new Date();
  const to = customTo || now.toISOString().slice(0, 10);
  const d = new Date(now);
  switch (range) {
    case 'today':
      return { from: to, to };
    case 'yesterday':
      d.setDate(d.getDate() - 1);
      return { from: d.toISOString().slice(0, 10), to: d.toISOString().slice(0, 10) };
    case 'last_7_days':
      d.setDate(d.getDate() - 6);
      return { from: d.toISOString().slice(0, 10), to };
    case 'last_30_days':
      d.setDate(d.getDate() - 29);
      return { from: d.toISOString().slice(0, 10), to };
    case 'this_month':
      return { from: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`, to };
    case 'this_year':
      return { from: `${now.getFullYear()}-01-01`, to };
    case 'custom':
      return { from: customFrom || '2020-01-01', to };
    default:
      return { from: '2020-01-01', to };
  }
}

export const supabaseStore = {
  async verifyTokenAndGetUser(accessToken: string): Promise<User | null> {
    const anon = requireAnonClient();
    const { data, error } = await anon.auth.getUser(accessToken);
    if (error || !data?.user) return null;
    const admin = getSupabaseAdminClient();
    let profile: Record<string, unknown> | null = null;
    if (admin) {
      const { data: p } = await admin.from('profiles').select('*').eq('id', data.user.id).single();
      profile = (p as Record<string, unknown> | null) || null;
    }
    if (!profile) {
      const userClient = createSupabaseUserClient(accessToken);
      if (userClient) {
        const { data: p } = await userClient
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();
        profile = (p as Record<string, unknown> | null) || null;
      }
    }
    if (!profile) return null;
    const user = mapProfileToUser(profile);
    if (user.account_status !== 'active') return null;
    return user;
  },

  async verifySupabaseAuthUser(emailRaw: string, password: string): Promise<{ user: User; token: string }> {
    const anon = requireAnonClient();
    const email = emailRaw.trim().toLowerCase();
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      throw new StoreError('Invalid email or password.', 401);
    }

    const admin = getSupabaseAdminClient();
    let profile: Record<string, unknown> | null = null;
    if (admin) {
      const { data: p } = await admin.from('profiles').select('*').eq('id', data.user.id).single();
      profile = (p as Record<string, unknown> | null) || null;
    }
    if (!profile) {
      const userClient = createSupabaseUserClient(data.session.access_token);
      if (userClient) {
        const { data: p } = await userClient
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();
        profile = (p as Record<string, unknown> | null) || null;
      }
    }
    if (!profile) {
      throw new StoreError('User profile not found in Supabase database.', 404);
    }
    const user = mapProfileToUser(profile);
    if (user.account_status !== 'active') {
      throw new StoreError('Your account is suspended. Contact Super Admin.', 403);
    }
    return { user, token: data.session.access_token };
  },

  async registerUser(input: {
    name: string;
    email: string;
    password: string;
    businessName?: string;
    mobile?: string;
  }): Promise<{ user: User; token: string }> {
    const admin = requireAdminClient();
    const anon = requireAnonClient();
    const email = input.email.trim().toLowerCase();
    const businessName = input.businessName?.trim() || `${input.name.trim()} Coconut Traders`;

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.name.trim(),
        business_name: businessName,
        phone: input.mobile?.trim() || '',
      },
    });
    if (createErr || !created.user) {
      throw new StoreError(createErr?.message || 'Unable to register account in Supabase.', 400);
    }

    const cfg = getServerConfig();
    const role: UserRole =
      cfg.superAdminEmail && email === cfg.superAdminEmail ? 'super_admin' : 'broker';

    await admin.from('profiles').upsert({
      id: created.user.id,
      full_name: input.name.trim(),
      email,
      phone: input.mobile?.trim() || '',
      role,
      account_status: 'active',
      business_name: businessName,
    });

    await admin.from('brokers').upsert(
      {
        user_id: created.user.id,
        broker_code: `BRK-${created.user.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
        broker_name: input.name.trim(),
        business_name: businessName,
        email,
        phone: input.mobile?.trim() || '',
        account_status: 'active',
      },
      { onConflict: 'user_id' },
    );

    const { data: signedIn, error: signErr } = await anon.auth.signInWithPassword({
      email,
      password: input.password,
    });
    if (signErr || !signedIn.session) {
      throw new StoreError(signErr?.message || 'Account created, please sign in.', 400);
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', created.user.id)
      .single();

    const user = mapProfileToUser((profile || { id: created.user.id, email, full_name: input.name }) as Record<string, unknown>);
    await writeAuditLog(user, user.id, 'broker_register', 'user', user.id, `Registered ${user.email}.`);
    return { user, token: signedIn.session.access_token };
  },

  async loginUser(emailRaw: string, password: string): Promise<{ user: User; token: string }> {
    const { user, token } = await this.verifySupabaseAuthUser(emailRaw, password);
    if (getSupabaseAdminClient()) {
      await writeAuditLog(user, user.id, 'login', 'user', user.id, `${user.name} signed in.`);
    }
    return { user, token };
  },

  async loginEnvSuperAdmin(emailRaw: string, password: string): Promise<{ user: User; token: string }> {
    const admin = requireAdminClient();
    const anon = requireAnonClient();
    const email = emailRaw.trim().toLowerCase();

    const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    let userId = listData?.users?.find((u) => (u.email || '').toLowerCase() === email)?.id;
    if (!userId) {
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'COCOPULSE Super Admin', business_name: 'COCOPULSE HQ' },
      });
      if (createErr || !created.user) {
        throw new StoreError(createErr?.message || 'Unable to initialize Super Admin account.', 500);
      }
      userId = created.user.id;
    } else {
      await admin.auth.admin.updateUserById(userId, { password, email_confirm: true });
    }

    await admin.from('profiles').upsert({
      id: userId,
      full_name: 'COCOPULSE Super Admin',
      email,
      role: 'super_admin',
      account_status: 'active',
      business_name: 'COCOPULSE HQ',
    });

    const { data: signedIn, error: signErr } = await anon.auth.signInWithPassword({ email, password });
    if (signErr || !signedIn.session) {
      throw new StoreError(signErr?.message || 'Admin sign-in failed.', 401);
    }
    const { data: profile } = await admin.from('profiles').select('*').eq('id', userId).single();
    const user = mapProfileToUser((profile || { id: userId, email, role: 'super_admin', full_name: 'COCOPULSE Super Admin' }) as Record<string, unknown>);
    await writeAuditLog(user, user.id, 'admin_login', 'user', user.id, `${user.name} signed in to Admin Panel.`);
    return { user, token: signedIn.session.access_token };
  },

  async forgotPassword(emailRaw: string): Promise<{ message: string }> {
    const anon = requireAnonClient();
    const { error } = await anon.auth.resetPasswordForEmail(emailRaw.trim().toLowerCase());
    if (error) throw new StoreError(error.message, 400);
    return { message: 'Password reset link has been sent to your registered email via Supabase Auth.' };
  },

  async updateProfile(
    user: User,
    patch: {
      name: string;
      business_name: string;
      mobile: string;
      default_rate: number;
      language: 'en' | 'ta';
      theme: 'light' | 'dark';
    },
  ): Promise<User> {
    const admin = requireAdminClient();
    const { data, error } = await admin
      .from('profiles')
      .update({
        full_name: patch.name.trim(),
        business_name: patch.business_name.trim(),
        phone: patch.mobile.trim(),
        default_rate: round2(patch.default_rate),
        language: patch.language,
        theme: patch.theme,
      })
      .eq('id', user.id)
      .select('*')
      .single();
    if (error || !data) throw new StoreError(error?.message || 'Failed to update profile.', 400);

    await admin
      .from('brokers')
      .update({
        broker_name: patch.name.trim(),
        business_name: patch.business_name.trim(),
        phone: patch.mobile.trim(),
      })
      .eq('user_id', user.id);

    await writeAuditLog(user, user.id, 'profile_update', 'user', user.id, 'Updated broker profile preferences.');
    return mapProfileToUser(data as Record<string, unknown>);
  },

  async updatePassword(user: User, _currentPassword: string, newPassword: string): Promise<void> {
    const admin = requireAdminClient();
    const { error } = await admin.auth.admin.updateUserById(user.id, { password: newPassword });
    if (error) throw new StoreError(error.message, 400);
    await writeAuditLog(user, user.id, 'password_change', 'user', user.id, 'Updated account password.');
  },

  async listFarmers(user: User, query: { search?: string; village?: string; brokerId?: string }): Promise<Farmer[]> {
    const admin = requireAdminClient();
    let q = admin.from('farmers').select('*, profiles:broker_id(full_name)').order('created_at', { ascending: false });
    if (user.role !== 'super_admin') {
      q = q.eq('broker_id', user.id);
    } else if (query.brokerId) {
      q = q.eq('broker_id', query.brokerId);
    }
    if (query.village) q = q.ilike('village', `%${query.village}%`);
    if (query.search) {
      q = q.or(
        `farmer_name.ilike.%${query.search}%,farmer_code.ilike.%${query.search}%,mobile.ilike.%${query.search}%,village.ilike.%${query.search}%`,
      );
    }

    const { data: rows, error } = await q;
    if (error) throw new StoreError(error.message, 500);

    const farmerIds = (rows || []).map((r) => r.id);
    const { data: sessions } = farmerIds.length
      ? await admin
          .from('harvesting_sessions')
          .select('farmer_id, coconut_count, total_amount, paid_amount, outstanding_amount, session_status')
          .in('farmer_id', farmerIds)
          .eq('session_status', 'Completed')
      : { data: [] };

    const { data: farms } = farmerIds.length
      ? await admin.from('farms').select('id, farmer_id').in('farmer_id', farmerIds)
      : { data: [] };

    return (rows || []).map((r: Record<string, unknown>) => {
      const fSess = (sessions || []).filter((s) => s.farmer_id === r.id);
      const fFarms = (farms || []).filter((fm) => fm.farmer_id === r.id);
      const prof = r.profiles as { full_name?: string } | null;
      return {
        id: String(r.id),
        broker_id: String(r.broker_id),
        broker_name: prof?.full_name || 'Broker',
        farmer_code: String(r.farmer_code),
        farmer_name: String(r.farmer_name),
        mobile: String(r.mobile),
        village: String(r.village),
        district: String(r.district),
        state: String(r.state || 'Tamil Nadu'),
        pin_code: String(r.pin_code || ''),
        address: String(r.address || ''),
        farm_name: String(r.farm_name || ''),
        profile_photo_path: r.profile_photo_path ? String(r.profile_photo_path) : null,
        rate_per_coconut: Number(r.rate_per_coconut),
        notes: String(r.notes || ''),
        status: r.status === 'archived' ? 'archived' : 'active',
        is_demo: r.is_demo ? 1 : 0,
        registration_date: String(r.registration_date),
        created_at: String(r.created_at),
        updated_at: String(r.updated_at),
        farm_count: fFarms.length,
        session_count: fSess.length,
        total_coconuts: fSess.reduce((a, b) => a + Number(b.coconut_count || 0), 0),
        total_amount: round2(fSess.reduce((a, b) => a + Number(b.total_amount || 0), 0)),
        total_paid: round2(fSess.reduce((a, b) => a + Number(b.paid_amount || 0), 0)),
        outstanding_amount: round2(fSess.reduce((a, b) => a + Number(b.outstanding_amount || 0), 0)),
      };
    });
  },

  async createFarmer(
    user: User,
    input: {
      farmer_name: string;
      mobile: string;
      village: string;
      district: string;
      state?: string;
      pin_code?: string;
      address?: string;
      farm_name?: string;
      gps_latitude?: number | null;
      gps_longitude?: number | null;
      rate_per_coconut: number;
      notes?: string;
    },
  ): Promise<Farmer> {
    const admin = requireAdminClient();
    const { count } = await admin
      .from('farmers')
      .select('id', { count: 'exact', head: true })
      .eq('broker_id', user.id);
    const farmerCode = `FARM-${String((count || 0) + 1).padStart(4, '0')}`;

    const { data, error } = await admin
      .from('farmers')
      .insert({
        broker_id: user.id,
        farmer_code: farmerCode,
        farmer_name: input.farmer_name.trim(),
        mobile: input.mobile.trim(),
        village: input.village.trim(),
        district: input.district.trim(),
        state: input.state?.trim() || 'Tamil Nadu',
        pin_code: input.pin_code?.trim() || '',
        address: input.address?.trim() || '',
        farm_name: input.farm_name?.trim() || '',
        rate_per_coconut: round2(input.rate_per_coconut),
        notes: input.notes?.trim() || '',
        registration_date: todayStr(),
      })
      .select('*')
      .single();

    if (error || !data) throw new StoreError(error?.message || 'Failed to create farmer.', 400);

    if (input.farm_name?.trim()) {
      const { count: fCount } = await admin
        .from('farms')
        .select('id', { count: 'exact', head: true })
        .eq('broker_id', user.id);
      await admin.from('farms').insert({
        broker_id: user.id,
        farmer_id: data.id,
        farm_code: `GROVE-${String((fCount || 0) + 1).padStart(4, '0')}`,
        farm_name: input.farm_name.trim(),
        gps_latitude: input.gps_latitude ?? null,
        gps_longitude: input.gps_longitude ?? null,
        address: input.address?.trim() || '',
        village: input.village.trim(),
        district: input.district.trim(),
        registration_date: todayStr(),
      });
    }

    await writeAuditLog(
      user,
      user.id,
      'farmer_create',
      'farmer',
      String(data.id),
      `Registered farmer ${data.farmer_name} (${farmerCode}) in Supabase.`,
    );
    const list = await this.listFarmers(user, { search: farmerCode });
    return list.find((f) => f.id === String(data.id)) || list[0];
  },

  async updateFarmer(
    user: User,
    farmerId: string,
    patch: Record<string, unknown>,
  ): Promise<Farmer> {
    const admin = requireAdminClient();
    const { data: existing } = await admin
      .from('farmers')
      .select('id, broker_id')
      .eq('id', farmerId)
      .single();
    if (!existing) throw new StoreError('Farmer not found.', 404);
    if (user.role !== 'super_admin' && existing.broker_id !== user.id) {
      throw new StoreError('Forbidden.', 403);
    }

    const updatePayload: Record<string, unknown> = {};
    for (const key of [
      'farmer_name',
      'mobile',
      'village',
      'district',
      'state',
      'pin_code',
      'address',
      'farm_name',
      'rate_per_coconut',
      'notes',
      'status',
    ]) {
      if (patch[key] !== undefined) updatePayload[key] = patch[key];
    }

    const { error } = await admin.from('farmers').update(updatePayload).eq('id', farmerId);
    if (error) throw new StoreError(error.message, 400);

    await writeAuditLog(user, String(existing.broker_id), 'farmer_update', 'farmer', farmerId, 'Updated farmer record.');
    const detail = await this.getFarmerDetail(user, farmerId);
    return detail.farmer;
  },

  async deleteFarmer(user: User, farmerId: string): Promise<void> {
    const admin = requireAdminClient();
    const { data: existing } = await admin
      .from('farmers')
      .select('id, broker_id, farmer_name')
      .eq('id', farmerId)
      .single();
    if (!existing) throw new StoreError('Farmer not found.', 404);
    if (user.role !== 'super_admin' && existing.broker_id !== user.id) {
      throw new StoreError('Forbidden.', 403);
    }
    const { count } = await admin
      .from('harvesting_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('farmer_id', farmerId);
    if ((count || 0) > 0) {
      throw new StoreError('Cannot delete farmer with harvesting history.', 409);
    }
    await admin.from('farms').delete().eq('farmer_id', farmerId);
    const { error } = await admin.from('farmers').delete().eq('id', farmerId);
    if (error) throw new StoreError(error.message, 400);
    await writeAuditLog(user, String(existing.broker_id), 'farmer_delete', 'farmer', farmerId, `Deleted farmer ${existing.farmer_name}.`);
  },

  async getFarmerDetail(user: User, farmerId: string) {
    const admin = requireAdminClient();
    const { data: row } = await admin.from('farmers').select('*').eq('id', farmerId).single();
    if (!row) throw new StoreError('Farmer not found.', 404);
    if (user.role !== 'super_admin' && row.broker_id !== user.id) throw new StoreError('Forbidden.', 403);

    const [farmers, farms, sessions, payRes, media] = await Promise.all([
      this.listFarmers(user, { search: String(row.farmer_code) }),
      this.listFarms(user, { farmerId }),
      this.listSessions(user, { farmerId }),
      this.listPayments(user, { farmerId }),
      this.listMedia(user, { search: '' }),
    ]);

    return {
      farmer: farmers.find((f) => f.id === farmerId) || farmers[0],
      farms,
      sessions,
      payments: payRes.payments,
      media: media.filter((m) => m.farmer_id === farmerId),
    };
  },

  async listFarms(user: User, query: { farmerId?: string; brokerId?: string; search?: string }): Promise<Farm[]> {
    const admin = requireAdminClient();
    let q = admin
      .from('farms')
      .select('*, farmers:farmer_id(farmer_name, farmer_code), profiles:broker_id(full_name)')
      .order('created_at', { ascending: false });
    if (user.role !== 'super_admin') {
      q = q.eq('broker_id', user.id);
    } else if (query.brokerId) {
      q = q.eq('broker_id', query.brokerId);
    }
    if (query.farmerId) q = q.eq('farmer_id', query.farmerId);
    if (query.search) {
      q = q.or(`farm_name.ilike.%${query.search}%,farm_code.ilike.%${query.search}%,village.ilike.%${query.search}%`);
    }

    const { data: rows, error } = await q;
    if (error) throw new StoreError(error.message, 500);

    const farmIds = (rows || []).map((r) => r.id);
    const { data: sessions } = farmIds.length
      ? await admin
          .from('harvesting_sessions')
          .select('farm_id, coconut_count')
          .in('farm_id', farmIds)
          .eq('session_status', 'Completed')
      : { data: [] };

    return (rows || []).map((r: Record<string, unknown>) => {
      const f = r.farmers as { farmer_name?: string; farmer_code?: string } | null;
      const b = r.profiles as { full_name?: string } | null;
      const fmSess = (sessions || []).filter((s) => s.farm_id === r.id);
      return {
        id: String(r.id),
        broker_id: String(r.broker_id),
        farmer_id: String(r.farmer_id),
        farm_code: String(r.farm_code),
        farm_name: String(r.farm_name),
        gps_latitude: r.gps_latitude !== null ? Number(r.gps_latitude) : null,
        gps_longitude: r.gps_longitude !== null ? Number(r.gps_longitude) : null,
        address: String(r.address || ''),
        village: String(r.village || ''),
        district: String(r.district || ''),
        farm_photo_path: r.farm_photo_path ? String(r.farm_photo_path) : null,
        status: r.status === 'archived' ? 'archived' : 'active',
        registration_date: String(r.registration_date),
        created_at: String(r.created_at),
        updated_at: String(r.updated_at),
        farmer_name: f?.farmer_name || 'Unknown',
        farmer_code: f?.farmer_code || '',
        broker_name: b?.full_name || 'Broker',
        total_sessions: fmSess.length,
        total_coconuts: fmSess.reduce((a, s) => a + Number(s.coconut_count || 0), 0),
      };
    });
  },

  async createFarm(
    user: User,
    input: {
      farmer_id: string;
      farm_name: string;
      gps_latitude?: number | null;
      gps_longitude?: number | null;
      address?: string;
      village?: string;
      district?: string;
    },
  ): Promise<Farm> {
    const admin = requireAdminClient();
    const { data: farmer } = await admin
      .from('farmers')
      .select('id, broker_id, village, district, address, farmer_name')
      .eq('id', input.farmer_id)
      .single();
    if (!farmer) throw new StoreError('Farmer not found.', 404);
    if (user.role !== 'super_admin' && farmer.broker_id !== user.id) {
      throw new StoreError('Forbidden.', 403);
    }

    const { count } = await admin
      .from('farms')
      .select('id', { count: 'exact', head: true })
      .eq('broker_id', farmer.broker_id);
    const farmCode = `GROVE-${String((count || 0) + 1).padStart(4, '0')}`;

    const { data, error } = await admin
      .from('farms')
      .insert({
        broker_id: farmer.broker_id,
        farmer_id: farmer.id,
        farm_code: farmCode,
        farm_name: input.farm_name.trim(),
        gps_latitude: input.gps_latitude ?? null,
        gps_longitude: input.gps_longitude ?? null,
        address: input.address?.trim() || farmer.address || '',
        village: input.village?.trim() || farmer.village || '',
        district: input.district?.trim() || farmer.district || '',
        registration_date: todayStr(),
      })
      .select('*')
      .single();

    if (error || !data) throw new StoreError(error?.message || 'Unable to register farm.', 400);
    await writeAuditLog(
      user,
      String(farmer.broker_id),
      'farm_create',
      'farm',
      String(data.id),
      `Created farm ${data.farm_name} (${farmCode}) for ${farmer.farmer_name}.`,
    );
    const list = await this.listFarms(user, { farmerId: farmer.id });
    return list.find((fm) => fm.id === String(data.id)) || list[0];
  },

  async listSessions(
    user: User,
    filters: { farmerId?: string; brokerId?: string; status?: string; paymentStatus?: string; from?: string; to?: string },
  ): Promise<HarvestingSession[]> {
    const admin = requireAdminClient();
    let q = admin
      .from('harvesting_sessions')
      .select('*, farmers:farmer_id(farmer_name, farmer_code, mobile, village, district, address, farm_name), farms:farm_id(farm_name, farm_code), profiles:broker_id(full_name)')
      .order('created_at', { ascending: false });
    if (user.role !== 'super_admin') {
      q = q.eq('broker_id', user.id);
    } else if (filters.brokerId) {
      q = q.eq('broker_id', filters.brokerId);
    }
    if (filters.farmerId) q = q.eq('farmer_id', filters.farmerId);
    if (filters.status) q = q.eq('session_status', filters.status);
    if (filters.paymentStatus) q = q.eq('payment_status', filters.paymentStatus);
    if (filters.from) q = q.gte('collection_date', filters.from);
    if (filters.to) q = q.lte('collection_date', filters.to);

    const { data, error } = await q;
    if (error) throw new StoreError(error.message, 500);

    return (data || []).map((r: Record<string, unknown>) => {
      const f = r.farmers as Record<string, string> | null;
      const fm = r.farms as Record<string, string> | null;
      const b = r.profiles as { full_name?: string } | null;
      return {
        id: String(r.id),
        broker_id: String(r.broker_id),
        broker_name: b?.full_name || 'Broker',
        farmer_id: String(r.farmer_id),
        farm_id: r.farm_id ? String(r.farm_id) : null,
        session_code: String(r.session_code),
        receipt_number: r.receipt_number ? String(r.receipt_number) : null,
        collection_date: String(r.collection_date),
        start_time: r.start_time ? String(r.start_time) : String(r.created_at),
        end_time: r.end_time ? String(r.end_time) : null,
        coconut_count: Number(r.coconut_count || 0),
        ai_estimated_count: Number(r.ai_estimated_count || 0),
        confirmed_count: Number(r.confirmed_count || r.coconut_count || 0),
        manually_corrected: r.manually_corrected ? 1 : 0,
        rate_per_coconut: Number(r.rate_per_coconut),
        total_amount: Number(r.total_amount || 0),
        paid_amount: Number(r.paid_amount || 0),
        outstanding_amount: Number(r.outstanding_amount || 0),
        payment_status: r.payment_status as HarvestingSession['payment_status'],
        session_status: r.session_status as HarvestingSession['session_status'],
        is_demo: r.is_demo ? 1 : 0,
        created_at: String(r.created_at),
        completed_at: r.completed_at ? String(r.completed_at) : null,
        farmer_name: f?.farmer_name || 'Unknown',
        farmer_code: f?.farmer_code || '',
        mobile: f?.mobile || '',
        village: f?.village || '',
        district: f?.district || '',
        address: f?.address || '',
        farm_name: fm?.farm_name || f?.farm_name || '',
        farm_code: fm?.farm_code || '',
      };
    });
  },

  async getActiveSession(user: User): Promise<HarvestingSession | null> {
    const list = await this.listSessions(user, { status: 'In Progress' });
    return list.find((s) => s.broker_id === user.id) || null;
  },

  async startSession(
    user: User,
    input: { farmer_id: string; farm_id?: string | null; collection_date?: string },
  ): Promise<HarvestingSession> {
    const admin = requireAdminClient();
    const active = await this.getActiveSession(user);
    if (active) {
      throw new StoreError(`Finish or cancel active session ${active.session_code} first.`, 409);
    }

    const { data: farmer } = await admin
      .from('farmers')
      .select('*')
      .eq('id', input.farmer_id)
      .eq('broker_id', user.id)
      .single();
    if (!farmer) throw new StoreError('Farmer not found in your workspace.', 404);

    const sessionCode = `SES-${todayStr().replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const { data, error } = await admin
      .from('harvesting_sessions')
      .insert({
        broker_id: user.id,
        farmer_id: farmer.id,
        farm_id: input.farm_id || null,
        session_code: sessionCode,
        collection_date: input.collection_date || todayStr(),
        rate_per_coconut: farmer.rate_per_coconut,
        is_demo: Boolean(farmer.is_demo),
      })
      .select('id')
      .single();

    if (error || !data) throw new StoreError(error?.message || 'Unable to start session.', 400);
    await writeAuditLog(
      user,
      user.id,
      'session_start',
      'harvesting_session',
      String(data.id),
      `Started session ${sessionCode} for ${farmer.farmer_name}.`,
    );
    const list = await this.listSessions(user, { status: 'In Progress' });
    return list.find((s) => s.id === String(data.id)) || list[0];
  },

  async addCountLog(
    user: User,
    sessionId: string,
    input: {
      detection_source: CountLog['detection_source'];
      detected_count: number;
      confirmed_count: number;
      confidence?: string;
      correction_reason?: string;
      replace_total?: boolean;
    },
  ) {
    const admin = requireAdminClient();
    const { data: s } = await admin
      .from('harvesting_sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('broker_id', user.id)
      .single();
    if (!s) throw new StoreError('Session not found.', 404);
    if (s.session_status !== 'In Progress') throw new StoreError('Session is closed.', 400);

    const prevCount = Number(s.coconut_count || 0);
    const nextCount = input.replace_total
      ? Math.max(0, Math.round(input.confirmed_count))
      : Math.max(0, prevCount + Math.round(input.confirmed_count));
    const totalAmount = round2(nextCount * Number(s.rate_per_coconut));
    const outstanding = round2(Math.max(totalAmount - Number(s.paid_amount || 0), 0));
    const aiDelta =
      ['gemini_vision', 'browser_vision', 'camera_capture', 'custom_yolo'].includes(
        input.detection_source,
      )
        ? Math.max(0, Math.round(input.detected_count))
        : 0;

    await admin
      .from('harvesting_sessions')
      .update({
        coconut_count: nextCount,
        confirmed_count: nextCount,
        ai_estimated_count: Number(s.ai_estimated_count || 0) + aiDelta,
        manually_corrected:
          Boolean(s.manually_corrected) ||
          input.detection_source === 'manual' ||
          input.detected_count !== input.confirmed_count,
        total_amount: totalAmount,
        outstanding_amount: outstanding,
      })
      .eq('id', sessionId);

    const { data: log } = await admin
      .from('count_logs')
      .insert({
        session_id: sessionId,
        detection_source: input.detection_source,
        previous_count: prevCount,
        detected_count: Math.round(input.detected_count),
        confirmed_count: Math.round(input.confirmed_count),
        confidence: input.confidence || '',
        correction_reason: input.correction_reason || '',
        updated_by: user.id,
      })
      .select('*')
      .single();

    await admin.from('harvest_records').insert({
      session_id: sessionId,
      broker_id: user.id,
      farmer_id: s.farmer_id,
      farm_id: s.farm_id || null,
      coconut_count: Math.max(0, Math.round(input.confirmed_count)),
      counting_method: input.detection_source,
      verification_status:
        input.detected_count !== input.confirmed_count ? 'corrected' : 'verified',
    });

    if (aiDelta > 0 && Math.abs(input.detected_count - input.confirmed_count) >= 15) {
      await admin.from('alerts').insert({
        broker_id: user.id,
        alert_type: 'count_mismatch',
        title: `AI vs Manual Mismatch (${s.session_code})`,
        description: `AI estimated ${input.detected_count}, broker confirmed ${input.confirmed_count}.`,
        severity: 'medium',
        farmer_id: s.farmer_id,
        farm_id: s.farm_id || null,
        session_id: sessionId,
      });
    }

    const sessions = await this.listSessions(user, { status: 'In Progress' });
    return {
      session: sessions.find((x) => x.id === sessionId)!,
      log: log as CountLog,
    };
  },

  async completeSession(
    user: User,
    sessionId: string,
    input: { final_count?: number; correction_reason?: string },
  ): Promise<HarvestingSession> {
    const admin = requireAdminClient();
    const { data: s } = await admin
      .from('harvesting_sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('broker_id', user.id)
      .single();
    if (!s) throw new StoreError('Session not found.', 404);
    if (s.session_status !== 'In Progress') throw new StoreError('Session already closed.', 400);

    const finalCount =
      typeof input.final_count === 'number'
        ? Math.max(0, Math.round(input.final_count))
        : Number(s.coconut_count || 0);
    if (finalCount <= 0) throw new StoreError('Cannot complete session with 0 coconuts.', 400);

    const total = round2(finalCount * Number(s.rate_per_coconut));
    const paid = Number(s.paid_amount || 0);
    const outstanding = round2(Math.max(total - paid, 0));
    const payStatus = paid >= total ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Pending';
    const receiptNumber = `RCP-${todayStr().replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    const prevCount = Number(s.coconut_count || 0);
    const wasAdjusted = finalCount !== prevCount;
    if (wasAdjusted) {
      await admin.from('count_logs').insert({
        session_id: sessionId,
        detection_source: 'manual',
        previous_count: prevCount,
        detected_count: prevCount,
        confirmed_count: finalCount,
        confidence: 'final_confirmation',
        correction_reason: input.correction_reason || 'Final count confirmation',
        updated_by: user.id,
      });
    }

    await admin
      .from('harvesting_sessions')
      .update({
        coconut_count: finalCount,
        confirmed_count: finalCount,
        manually_corrected: Boolean(s.manually_corrected) || wasAdjusted,
        total_amount: total,
        outstanding_amount: outstanding,
        payment_status: payStatus,
        session_status: 'Completed',
        receipt_number: receiptNumber,
        end_time: now,
        completed_at: now,
      })
      .eq('id', sessionId);

    const { count: existingRecs } = await admin
      .from('harvest_records')
      .select('id', { count: 'exact', head: true })
      .eq('session_id', sessionId);
    if (!existingRecs || wasAdjusted) {
      await admin.from('harvest_records').insert({
        session_id: sessionId,
        broker_id: user.id,
        farmer_id: s.farmer_id,
        farm_id: s.farm_id || null,
        coconut_count: finalCount,
        counting_method: wasAdjusted || s.manually_corrected ? 'manual' : s.detection_source || 'manual',
        verification_status: wasAdjusted || s.manually_corrected ? 'corrected' : 'verified',
        recorded_at: now,
      });
    }

    await admin.from('receipts').upsert(
      {
        receipt_number: receiptNumber,
        broker_id: user.id,
        farmer_id: s.farmer_id,
        session_id: sessionId,
        total_amount: total,
        paid_amount: paid,
        outstanding_amount: outstanding,
      },
      { onConflict: 'session_id' },
    );

    await writeAuditLog(
      user,
      user.id,
      'session_complete',
      'harvesting_session',
      sessionId,
      `Completed ${s.session_code}: ${finalCount} × ₹${s.rate_per_coconut} = ₹${total}.`,
    );

    const detail = await this.getSessionDetail(user, sessionId);
    return detail.session;
  },

  async cancelSession(user: User, sessionId: string): Promise<void> {
    const admin = requireAdminClient();
    const { data: s } = await admin.from('harvesting_sessions').select('id, broker_id, session_code').eq('id', sessionId).single();
    if (!s) throw new StoreError('Session not found.', 404);
    if (user.role !== 'super_admin' && s.broker_id !== user.id) throw new StoreError('Forbidden.', 403);
    await admin
      .from('harvesting_sessions')
      .update({ session_status: 'Cancelled', end_time: new Date().toISOString() })
      .eq('id', sessionId);
    await writeAuditLog(user, String(s.broker_id), 'session_cancel', 'harvesting_session', sessionId, `Cancelled ${s.session_code}.`);
  },

  async correctSessionCount(user: User, sessionId: string, newCount: number, reason: string): Promise<HarvestingSession> {
    const admin = requireAdminClient();
    const { data: s } = await admin.from('harvesting_sessions').select('*').eq('id', sessionId).single();
    if (!s) throw new StoreError('Session not found.', 404);
    if (user.role !== 'super_admin' && s.broker_id !== user.id) throw new StoreError('Forbidden.', 403);

    const prev = Number(s.coconut_count || 0);
    const next = Math.max(1, Math.round(newCount));
    const total = round2(next * Number(s.rate_per_coconut));
    const paid = Number(s.paid_amount || 0);
    const out = round2(Math.max(total - paid, 0));
    const payStatus = paid >= total ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Pending';

    await admin
      .from('harvesting_sessions')
      .update({
        coconut_count: next,
        confirmed_count: next,
        manually_corrected: true,
        total_amount: total,
        outstanding_amount: out,
        payment_status: payStatus,
      })
      .eq('id', sessionId);

    await admin.from('count_logs').insert({
      session_id: sessionId,
      detection_source: 'post_completion_correction',
      previous_count: prev,
      detected_count: prev,
      confirmed_count: next,
      confidence: 'authorized_edit',
      correction_reason: reason.trim(),
      updated_by: user.id,
    });

    await writeAuditLog(
      user,
      String(s.broker_id),
      'session_count_correction',
      'harvesting_session',
      sessionId,
      `Corrected count ${prev} -> ${next} (${reason.trim()}).`,
    );
    const detail = await this.getSessionDetail(user, sessionId);
    return detail.session;
  },

  async getSessionDetail(user: User, sessionId: string) {
    const admin = requireAdminClient();
    const sessions = await this.listSessions(user, {});
    const session = sessions.find((x) => x.id === sessionId);
    if (!session) throw new StoreError('Session not found.', 404);

    const [{ data: logs }, { data: payments }, media, { data: audits }] = await Promise.all([
      admin.from('count_logs').select('*').eq('session_id', sessionId).order('created_at', { ascending: false }),
      admin.from('payments').select('*').eq('session_id', sessionId).order('created_at', { ascending: false }),
      this.listMedia(user, {}),
      admin.from('audit_logs').select('*').eq('entity_id', sessionId).order('created_at', { ascending: false }),
    ]);

    return {
      session,
      logs: (logs || []) as CountLog[],
      payments: (payments || []) as PaymentRecord[],
      media: media.filter((m) => m.session_id === sessionId),
      audits: (audits || []) as AuditLogRecord[],
    };
  },

  async listPayments(
    user: User,
    filters: { brokerId?: string; farmerId?: string; status?: string; from?: string; to?: string },
  ) {
    const admin = requireAdminClient();
    const sessions = await this.listSessions(user, {
      brokerId: filters.brokerId,
      farmerId: filters.farmerId,
      status: 'Completed',
      paymentStatus: filters.status,
    });

    let pq = admin
      .from('payments')
      .select('*, farmers:farmer_id(farmer_name, farmer_code, mobile), harvesting_sessions:session_id(session_code, receipt_number, total_amount, payment_status), profiles:broker_id(full_name)')
      .order('created_at', { ascending: false });
    if (user.role !== 'super_admin') pq = pq.eq('broker_id', user.id);
    else if (filters.brokerId) pq = pq.eq('broker_id', filters.brokerId);
    if (filters.farmerId) pq = pq.eq('farmer_id', filters.farmerId);
    if (filters.from) pq = pq.gte('payment_date', filters.from);
    if (filters.to) pq = pq.lte('payment_date', filters.to);

    const { data: rows, error } = await pq;
    if (error) throw new StoreError(error.message, 500);

    const payments: PaymentRecord[] = (rows || []).map((r: Record<string, unknown>) => {
      const f = r.farmers as Record<string, string> | null;
      const s = r.harvesting_sessions as Record<string, unknown> | null;
      const b = r.profiles as { full_name?: string } | null;
      return {
        id: String(r.id),
        broker_id: String(r.broker_id),
        broker_name: b?.full_name || 'Broker',
        farmer_id: String(r.farmer_id),
        farm_id: r.farm_id ? String(r.farm_id) : null,
        session_id: String(r.session_id),
        total_amount: Number(s?.total_amount ?? r.total_amount ?? 0),
        amount: Number(r.amount),
        outstanding_after: Number(r.outstanding_after ?? 0),
        payment_method: r.payment_method as PaymentRecord['payment_method'],
        payment_date: String(r.payment_date),
        reference_number: String(r.reference_number || ''),
        notes: String(r.notes || ''),
        payment_status: (s?.payment_status as PaymentRecord['payment_status']) || 'Paid',
        is_adjustment: r.is_adjustment ? 1 : 0,
        created_at: String(r.created_at),
        session_code: s?.session_code ? String(s.session_code) : '',
        receipt_number: s?.receipt_number ? String(s.receipt_number) : null,
        farmer_name: f?.farmer_name || 'Unknown',
        farmer_code: f?.farmer_code || '',
        mobile: f?.mobile || '',
      };
    });

    return { sessions, payments };
  },

  async recordPayment(
    user: User,
    input: {
      session_id: string;
      amount: number;
      payment_method: PaymentRecord['payment_method'];
      payment_date?: string;
      reference_number?: string;
      notes?: string;
      allow_adjustment?: boolean;
      idempotency_key?: string;
    },
  ) {
    const admin = requireAdminClient();
    const { data: s } = await admin
      .from('harvesting_sessions')
      .select('id, broker_id, session_code')
      .eq('id', input.session_id)
      .single();
    if (!s) throw new StoreError('Session not found.', 404);
    if (user.role !== 'super_admin' && s.broker_id !== user.id) throw new StoreError('Forbidden.', 403);

    const { data, error } = await admin.rpc('record_payment_atomic', {
      p_broker_id: s.broker_id,
      p_session_id: s.id,
      p_amount: round2(input.amount),
      p_payment_method: input.payment_method,
      p_payment_date: input.payment_date || todayStr(),
      p_reference_number: input.reference_number || '',
      p_notes: input.notes || '',
      p_allow_adjustment: Boolean(input.allow_adjustment),
      p_idempotency_key: input.idempotency_key || null,
    });
    if (error) throw new StoreError(error.message, 400);

    await writeAuditLog(
      user,
      String(s.broker_id),
      'payment_record',
      'payment',
      String((data as Record<string, unknown>)?.payment_id || ''),
      `Recorded ₹${input.amount} (${input.payment_method}) via atomic RPC for ${s.session_code}.`,
    );

    const detail = await this.getSessionDetail(user, s.id);
    return { payment: data, session: detail.session };
  },

  async uploadMedia(
    user: User,
    input: {
      file_name: string;
      file_type: string;
      category: MediaFileRecord['category'];
      base64_data: string;
      farmer_id?: string | null;
      farm_id?: string | null;
      session_id?: string | null;
    },
  ): Promise<MediaFileRecord> {
    const admin = requireAdminClient();
    const cleanB64 = input.base64_data.includes(',')
      ? input.base64_data.split(',')[1]
      : input.base64_data;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
      throw new StoreError('File must be between 1 byte and 15 MB.', 400);
    }

    const bucket = bucketForCategory(input.category);
    const safeName = path.basename(input.file_name || 'upload.bin').replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${user.id}/${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${safeName}`;

    const { error: uploadErr } = await admin.storage
      .from(bucket)
      .upload(storagePath, buffer, { contentType: input.file_type, upsert: false });
    if (uploadErr) {
      await admin.from('alerts').insert({
        broker_id: user.id,
        alert_type: 'failed_upload',
        title: `Storage Upload Failed (${safeName})`,
        description: uploadErr.message,
        severity: 'high',
        session_id: input.session_id || null,
      });
      throw new StoreError(`Supabase Storage upload failed: ${uploadErr.message}`, 500);
    }

    const { data, error } = await admin
      .from('media_files')
      .insert({
        broker_id: user.id,
        farmer_id: input.farmer_id || null,
        farm_id: input.farm_id || null,
        session_id: input.session_id || null,
        file_name: safeName,
        file_type: input.file_type,
        category: input.category,
        storage_bucket: bucket,
        storage_path: storagePath,
        uploaded_by: user.id,
        file_size: buffer.length,
      })
      .select('*')
      .single();

    if (error || !data) throw new StoreError(error?.message || 'Unable to save media metadata.', 500);

    if (input.category === 'farmer_photo' && input.farmer_id) {
      await admin.from('farmers').update({ profile_photo_path: storagePath }).eq('id', input.farmer_id);
    }
    if (input.category === 'farm_photo' && input.farm_id) {
      await admin.from('farms').update({ farm_photo_path: storagePath }).eq('id', input.farm_id);
    }
    if (input.category === 'receipt' && input.session_id) {
      await admin.from('receipts').update({ pdf_storage_path: storagePath }).eq('session_id', input.session_id);
    }

    const { data: signed } = await admin.storage.from(bucket).createSignedUrl(storagePath, 300);
    await writeAuditLog(user, user.id, 'media_upload', 'media_file', String(data.id), `Uploaded ${safeName} to ${bucket}.`);
    return {
      ...(data as MediaFileRecord),
      signed_url: signed?.signedUrl,
    };
  },

  async listMedia(
    user: User,
    filters: { category?: string; brokerId?: string; search?: string },
  ): Promise<MediaFileRecord[]> {
    const admin = requireAdminClient();
    let q = admin
      .from('media_files')
      .select('*, farmers:farmer_id(farmer_name, farmer_code), farms:farm_id(farm_name), harvesting_sessions:session_id(session_code), profiles:broker_id(full_name)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (user.role !== 'super_admin') q = q.eq('broker_id', user.id);
    else if (filters.brokerId) q = q.eq('broker_id', filters.brokerId);
    if (filters.category && filters.category !== 'all') q = q.eq('category', filters.category);
    if (filters.search) q = q.ilike('file_name', `%${filters.search}%`);

    const { data, error } = await q;
    if (error) throw new StoreError(error.message, 500);

    const results: MediaFileRecord[] = [];
    for (const r of (data || []) as Record<string, unknown>[]) {
      const { data: signed } = await admin.storage
        .from(String(r.storage_bucket))
        .createSignedUrl(String(r.storage_path), 300);
      const f = r.farmers as Record<string, string> | null;
      const fm = r.farms as Record<string, string> | null;
      const s = r.harvesting_sessions as Record<string, string> | null;
      const b = r.profiles as { full_name?: string } | null;
      results.push({
        id: String(r.id),
        broker_id: String(r.broker_id),
        broker_name: b?.full_name || 'Broker',
        farmer_id: r.farmer_id ? String(r.farmer_id) : null,
        farmer_name: f?.farmer_name,
        farmer_code: f?.farmer_code,
        farm_id: r.farm_id ? String(r.farm_id) : null,
        farm_name: fm?.farm_name,
        session_id: r.session_id ? String(r.session_id) : null,
        session_code: s?.session_code,
        file_name: String(r.file_name),
        file_type: String(r.file_type),
        category: r.category as MediaFileRecord['category'],
        storage_bucket: String(r.storage_bucket),
        storage_path: String(r.storage_path),
        uploaded_by: String(r.uploaded_by),
        file_size: Number(r.file_size || 0),
        created_at: String(r.created_at),
        signed_url: signed?.signedUrl,
      });
    }
    return results;
  },

  async deleteMedia(user: User, mediaId: string): Promise<void> {
    const admin = requireAdminClient();
    const { data: media } = await admin.from('media_files').select('*').eq('id', mediaId).single();
    if (!media) throw new StoreError('Media file not found.', 404);
    if (user.role !== 'super_admin' && media.broker_id !== user.id) throw new StoreError('Forbidden.', 403);
    await admin.storage.from(String(media.storage_bucket)).remove([String(media.storage_path)]);
    await admin.from('media_files').delete().eq('id', mediaId);
    await writeAuditLog(user, String(media.broker_id), 'media_delete', 'media_file', mediaId, `Deleted ${media.file_name}.`);
  },

  async getBrokerDashboard(user: User, includeDemo: boolean): Promise<DashboardData> {
    const [farmers, farms, sessions] = await Promise.all([
      this.listFarmers(user, {}),
      this.listFarms(user, {}),
      this.listSessions(user, {}),
    ]);
    const myFarmers = includeDemo ? farmers : farmers.filter((f) => f.is_demo === 0);
    const mySessions = includeDemo ? sessions : sessions.filter((s) => s.is_demo === 0);
    const completed = mySessions.filter((s) => s.session_status === 'Completed');
    const today = todayStr();
    const monthPrefix = today.slice(0, 7);

    const daily: DashboardData['charts']['daily'] = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      const iso = dt.toISOString().slice(0, 10);
      const ds = completed.filter((s) => s.collection_date === iso);
      daily.push({
        date: iso,
        label: dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        coconuts: ds.reduce((a, b) => a + b.coconut_count, 0),
        value: round2(ds.reduce((a, b) => a + b.total_amount, 0)),
      });
    }

    const monthly: DashboardData['charts']['monthly'] = [];
    for (let m = 5; m >= 0; m--) {
      const dt = new Date();
      dt.setDate(1);
      dt.setMonth(dt.getMonth() - m);
      const prefix = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const ms = completed.filter((s) => s.collection_date.startsWith(prefix));
      monthly.push({
        label: dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        coconuts: ms.reduce((a, b) => a + b.coconut_count, 0),
        value: round2(ms.reduce((a, b) => a + b.total_amount, 0)),
      });
    }

    return {
      hasDemoData: farmers.some((f) => f.is_demo === 1),
      summary: {
        totalFarmers: myFarmers.length,
        totalFarms: farms.length,
        demoFarmers: farmers.filter((f) => f.is_demo === 1).length,
        coconutsToday: completed.filter((s) => s.collection_date === today).reduce((a, b) => a + b.coconut_count, 0),
        coconutsThisMonth: completed.filter((s) => s.collection_date.startsWith(monthPrefix)).reduce((a, b) => a + b.coconut_count, 0),
        totalCoconutsAllTime: completed.reduce((a, b) => a + b.coconut_count, 0),
        totalPaymentAmount: round2(completed.reduce((a, b) => a + b.total_amount, 0)),
        totalPaidAmount: round2(completed.reduce((a, b) => a + b.paid_amount, 0)),
        pendingPayments: round2(completed.reduce((a, b) => a + b.outstanding_amount, 0)),
        completedSessions: completed.length,
      },
      activeSession: sessions.find((s) => s.session_status === 'In Progress') || null,
      charts: { daily, weekly: daily, monthly },
      topFarmers: [...myFarmers]
        .sort((a, b) => (b.total_coconuts || 0) - (a.total_coconuts || 0))
        .slice(0, 6)
        .map((f) => ({
          id: f.id,
          farmer_code: f.farmer_code,
          farmer_name: f.farmer_name,
          village: f.village,
          is_demo: f.is_demo,
          sessions_count: f.session_count || 0,
          total_coconuts: f.total_coconuts || 0,
          total_amount: f.total_amount || 0,
          outstanding_amount: f.outstanding_amount || 0,
        })),
      recentSessions: mySessions.slice(0, 8),
    };
  },

  async getAdminDashboard(adminUser: User, range = 'all', customFrom?: string, customTo?: string): Promise<AdminDashboardData> {
    const admin = requireAdminClient();
    const { from, to } = computeDateRange(range, customFrom, customTo);
    const [brokers, farmers, farms, sessions, payRes, media, alertsRes, logsRes, receiptsRes] =
      await Promise.all([
        this.listBrokers(),
        this.listFarmers(adminUser, {}),
        this.listFarms(adminUser, {}),
        this.listSessions(adminUser, { status: 'Completed', from, to }),
        this.listPayments(adminUser, { from, to }),
        this.listMedia(adminUser, {}),
        admin.from('alerts').select('id, status'),
        admin.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(12),
        admin.from('receipts').select('id', { count: 'exact', head: true }),
      ]);

    const totalHarvestValue = round2(sessions.reduce((a, b) => a + b.total_amount, 0));
    const totalAmountPaid = round2(sessions.reduce((a, b) => a + b.paid_amount, 0));
    const pendingPayments = round2(sessions.reduce((a, b) => a + b.outstanding_amount, 0));

    const dailyMap = new Map<string, { coconuts: number; value: number }>();
    const monthlyMap = new Map<string, { coconuts: number; value: number }>();
    const brokerMap = new Map<string, { coconuts: number; value: number }>();
    const farmerMap = new Map<string, { coconuts: number; value: number }>();
    const farmMap = new Map<string, { coconuts: number; value: number }>();

    for (const s of sessions) {
      const d = dailyMap.get(s.collection_date) || { coconuts: 0, value: 0 };
      d.coconuts += s.coconut_count;
      d.value = round2(d.value + s.total_amount);
      dailyMap.set(s.collection_date, d);

      const mk = s.collection_date.slice(0, 7);
      const m = monthlyMap.get(mk) || { coconuts: 0, value: 0 };
      m.coconuts += s.coconut_count;
      m.value = round2(m.value + s.total_amount);
      monthlyMap.set(mk, m);

      const bn = s.broker_name || 'Broker';
      const bm = brokerMap.get(bn) || { coconuts: 0, value: 0 };
      bm.coconuts += s.coconut_count;
      bm.value = round2(bm.value + s.total_amount);
      brokerMap.set(bn, bm);

      const fn = s.farmer_name || 'Farmer';
      const fm = farmerMap.get(fn) || { coconuts: 0, value: 0 };
      fm.coconuts += s.coconut_count;
      fm.value = round2(fm.value + s.total_amount);
      farmerMap.set(fn, fm);

      const gn = s.farm_name || 'Unassigned Farm';
      const gm = farmMap.get(gn) || { coconuts: 0, value: 0 };
      gm.coconuts += s.coconut_count;
      gm.value = round2(gm.value + s.total_amount);
      farmMap.set(gn, gm);
    }

    return {
      range,
      from,
      to,
      stats: {
        totalBrokers: brokers.filter((b) => b.role === 'broker').length,
        activeBrokers: brokers.filter((b) => b.role === 'broker' && b.account_status === 'active').length,
        totalFarmers: farmers.length,
        totalFarms: farms.length,
        totalSessions: sessions.length,
        totalCoconuts: sessions.reduce((a, b) => a + b.coconut_count, 0),
        totalHarvestValue,
        totalPaymentsCount: payRes.payments.length,
        totalAmountPaid,
        pendingPayments,
        totalUploadedMedia: media.length,
        totalReceipts: receiptsRes.count || 0,
        totalReportsExported: 0,
        activeAlerts: (alertsRes.data || []).filter((a) => a.status !== 'resolved').length,
      },
      charts: {
        daily: Array.from(dailyMap.entries()).sort(([a], [b]) => a.localeCompare(b)).slice(-14).map(([label, v]) => ({ label, ...v })),
        monthly: Array.from(monthlyMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([label, v]) => ({ label, ...v })),
        byBroker: Array.from(brokerMap.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.coconuts - a.coconuts).slice(0, 8),
        byFarmer: Array.from(farmerMap.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.coconuts - a.coconuts).slice(0, 8),
        byFarm: Array.from(farmMap.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.coconuts - a.coconuts).slice(0, 8),
        paymentSplit: [
          { name: 'Paid', value: totalAmountPaid },
          { name: 'Pending', value: pendingPayments },
        ],
      },
      recentActivity: (logsRes.data || []) as AuditLogRecord[],
      recentSessions: sessions.slice(0, 10),
    };
  },

  async listBrokers(): Promise<BrokerRecord[]> {
    const admin = requireAdminClient();
    const { data: profiles } = await admin.from('profiles').select('*').order('created_at', { ascending: false });
    const { data: brokers } = await admin.from('brokers').select('*');
    const { data: farmers } = await admin.from('farmers').select('id, broker_id');
    const { data: farms } = await admin.from('farms').select('id, broker_id');
    const { data: sessions } = await admin
      .from('harvesting_sessions')
      .select('broker_id, coconut_count, total_amount, paid_amount, outstanding_amount')
      .eq('session_status', 'Completed');

    return (profiles || []).map((p: Record<string, unknown>) => {
      const bRow = (brokers || []).find((b) => b.user_id === p.id);
      const uid = String(p.id);
      const bSess = (sessions || []).filter((s) => s.broker_id === uid);
      return {
        id: uid,
        user_id: uid,
        broker_code: bRow?.broker_code || `BRK-${uid.slice(0, 6).toUpperCase()}`,
        broker_name: String(p.full_name || ''),
        business_name: String(p.business_name || ''),
        email: String(p.email || ''),
        phone: String(p.phone || ''),
        address: String(p.address || ''),
        role: p.role === 'super_admin' ? 'super_admin' : 'broker',
        account_status: (p.account_status as AccountStatus) || 'active',
        registration_date: String(p.created_at || '').slice(0, 10),
        created_at: String(p.created_at || ''),
        total_farmers: (farmers || []).filter((f) => f.broker_id === uid).length,
        total_farms: (farms || []).filter((fm) => fm.broker_id === uid).length,
        total_sessions: bSess.length,
        total_coconuts: bSess.reduce((a, s) => a + Number(s.coconut_count || 0), 0),
        total_harvest_value: round2(bSess.reduce((a, s) => a + Number(s.total_amount || 0), 0)),
        total_paid: round2(bSess.reduce((a, s) => a + Number(s.paid_amount || 0), 0)),
        total_outstanding: round2(bSess.reduce((a, s) => a + Number(s.outstanding_amount || 0), 0)),
      };
    });
  },

  async updateBrokerOrUserByAdmin(
    adminUser: User,
    targetUserId: string,
    patch: Partial<{ name: string; business_name: string; mobile: string; address: string; account_status: AccountStatus; role: UserRole }>,
  ): Promise<User> {
    const admin = requireAdminClient();
    const updateObj: Record<string, unknown> = {};
    if (patch.name !== undefined) updateObj.full_name = patch.name.trim();
    if (patch.business_name !== undefined) updateObj.business_name = patch.business_name.trim();
    if (patch.mobile !== undefined) updateObj.phone = patch.mobile.trim();
    if (patch.address !== undefined) updateObj.address = patch.address.trim();
    if (patch.account_status !== undefined) updateObj.account_status = patch.account_status;
    if (patch.role !== undefined) updateObj.role = patch.role;

    const { data, error } = await admin.from('profiles').update(updateObj).eq('id', targetUserId).select('*').single();
    if (error || !data) throw new StoreError(error?.message || 'Unable to update user.', 400);

    await admin
      .from('brokers')
      .update({
        broker_name: data.full_name,
        business_name: data.business_name,
        phone: data.phone,
        account_status: data.account_status,
      })
      .eq('user_id', targetUserId);

    await writeAuditLog(adminUser, targetUserId, 'admin_user_update', 'user', targetUserId, `Admin updated ${data.email}.`);
    return mapProfileToUser(data as Record<string, unknown>);
  },

  async listHarvestRecords(filters: { search?: string; brokerId?: string; method?: string; page?: number; pageSize?: number }) {
    const admin = requireAdminClient();
    const page = Math.max(1, filters.page || 1);
    const pageSize = Math.min(100, Math.max(5, filters.pageSize || 20));
    let q = admin
      .from('harvest_records')
      .select('*, harvesting_sessions:session_id(session_code), farmers:farmer_id(farmer_name, farmer_code), farms:farm_id(farm_name), profiles:broker_id(full_name)', { count: 'exact' })
      .order('recorded_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (filters.brokerId) q = q.eq('broker_id', filters.brokerId);
    if (filters.method) q = q.eq('counting_method', filters.method);

    const { data, count, error } = await q;
    if (error) throw new StoreError(error.message, 500);
    const items = (data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      session_id: String(r.session_id),
      session_code: (r.harvesting_sessions as { session_code?: string } | null)?.session_code || '',
      broker_id: String(r.broker_id),
      broker_name: (r.profiles as { full_name?: string } | null)?.full_name || 'Broker',
      farmer_id: String(r.farmer_id),
      farmer_name: (r.farmers as { farmer_name?: string } | null)?.farmer_name || 'Unknown',
      farmer_code: (r.farmers as { farmer_code?: string } | null)?.farmer_code || '',
      farm_id: r.farm_id ? String(r.farm_id) : null,
      farm_name: (r.farms as { farm_name?: string } | null)?.farm_name || '',
      coconut_count: Number(r.coconut_count || 0),
      counting_method: String(r.counting_method),
      verification_status: r.verification_status as 'pending' | 'verified' | 'corrected' | 'flagged',
      recorded_at: String(r.recorded_at),
    }));
    return { items, total: count || items.length, page, pageSize };
  },

  async listAlerts(filters: { status?: string; severity?: string }): Promise<AlertRecord[]> {
    const admin = requireAdminClient();
    let q = admin
      .from('alerts')
      .select('*, profiles:broker_id(full_name), farmers:farmer_id(farmer_name), harvesting_sessions:session_id(session_code)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (filters.status && filters.status !== 'all') q = q.eq('status', filters.status);
    if (filters.severity && filters.severity !== 'all') q = q.eq('severity', filters.severity);
    const { data, error } = await q;
    if (error) throw new StoreError(error.message, 500);
    return (data || []).map((r: Record<string, unknown>) => ({
      ...(r as unknown as AlertRecord),
      broker_name: (r.profiles as { full_name?: string } | null)?.full_name || 'Platform',
      farmer_name: (r.farmers as { farmer_name?: string } | null)?.farmer_name,
      session_code: (r.harvesting_sessions as { session_code?: string } | null)?.session_code,
    }));
  },

  async updateAlertStatus(adminUser: User, alertId: string, status: 'acknowledged' | 'resolved'): Promise<AlertRecord> {
    const admin = requireAdminClient();
    const { data, error } = await admin
      .from('alerts')
      .update({
        status,
        resolved_by: status === 'resolved' ? adminUser.id : null,
        resolved_at: status === 'resolved' ? new Date().toISOString() : null,
      })
      .eq('id', alertId)
      .select('*')
      .single();
    if (error || !data) throw new StoreError(error?.message || 'Unable to update alert.', 400);
    await writeAuditLog(adminUser, data.broker_id ? String(data.broker_id) : null, 'alert_update', 'alert', alertId, `Marked alert ${status}.`);
    return data as AlertRecord;
  },

  async listAuditLogs(filters: { search?: string; brokerId?: string; page?: number; pageSize?: number }) {
    const admin = requireAdminClient();
    const page = Math.max(1, filters.page || 1);
    const pageSize = Math.min(100, Math.max(10, filters.pageSize || 25));
    let q = admin
      .from('audit_logs')
      .select('*, actor:user_id(full_name, email)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (filters.brokerId) q = q.eq('broker_id', filters.brokerId);
    if (filters.search) q = q.or(`action.ilike.%${filters.search}%,description.ilike.%${filters.search}%`);
    const { data, count, error } = await q;
    if (error) throw new StoreError(error.message, 500);
    const items = (data || []).map((r: Record<string, unknown>) => ({
      ...(r as unknown as AuditLogRecord),
      user_name: (r.actor as { full_name?: string } | null)?.full_name || 'System',
      user_email: (r.actor as { email?: string } | null)?.email || '',
    }));
    return { items, total: count || items.length, page, pageSize };
  },

  async getReports(user: User, filters: { from?: string; to?: string; brokerId?: string; includeDemo?: boolean }): Promise<ReportData> {
    const [sessions, farmers] = await Promise.all([
      this.listSessions(user, {
        status: 'Completed',
        brokerId: filters.brokerId,
        from: filters.from,
        to: filters.to,
      }),
      this.listFarmers(user, { brokerId: filters.brokerId }),
    ]);
    const filteredSessions = filters.includeDemo === false ? sessions.filter((s) => s.is_demo === 0) : sessions;
    const dailyMap = new Map<string, { sessions: number; coconuts: number; value: number; paid: number }>();
    const monthlyMap = new Map<string, { sessions: number; coconuts: number; value: number; paid: number }>();
    for (const s of filteredSessions) {
      const d = dailyMap.get(s.collection_date) || { sessions: 0, coconuts: 0, value: 0, paid: 0 };
      d.sessions += 1;
      d.coconuts += s.coconut_count;
      d.value = round2(d.value + s.total_amount);
      d.paid = round2(d.paid + s.paid_amount);
      dailyMap.set(s.collection_date, d);

      const mk = s.collection_date.slice(0, 7);
      const m = monthlyMap.get(mk) || { sessions: 0, coconuts: 0, value: 0, paid: 0 };
      m.sessions += 1;
      m.coconuts += s.coconut_count;
      m.value = round2(m.value + s.total_amount);
      m.paid = round2(m.paid + s.paid_amount);
      monthlyMap.set(mk, m);
    }

    const daily = Array.from(dailyMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([period, v]) => ({ period, ...v }));
    const monthly = Array.from(monthlyMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([period, v]) => ({ period, ...v }));
    return {
      totals: {
        totalSessions: filteredSessions.length,
        totalCoconuts: filteredSessions.reduce((a, b) => a + b.coconut_count, 0),
        totalCollectionValue: round2(filteredSessions.reduce((a, b) => a + b.total_amount, 0)),
        totalReceived: round2(filteredSessions.reduce((a, b) => a + b.paid_amount, 0)),
        totalOutstanding: round2(filteredSessions.reduce((a, b) => a + b.outstanding_amount, 0)),
      },
      daily,
      weekly: daily,
      monthly,
      farmerReport: farmers
        .filter((f) => (filters.includeDemo === false ? f.is_demo === 0 : true))
        .map((f) => {
          const fs = filteredSessions.filter((s) => s.farmer_id === f.id);
          return {
            id: f.id,
            farmer_code: f.farmer_code,
            farmer_name: f.farmer_name,
            broker_name: f.broker_name,
            mobile: f.mobile,
            village: f.village,
            district: f.district,
            current_rate: f.rate_per_coconut,
            is_demo: f.is_demo,
            sessions: fs.length,
            total_coconuts: fs.reduce((a, b) => a + b.coconut_count, 0),
            total_value: round2(fs.reduce((a, b) => a + b.total_amount, 0)),
            total_paid: round2(fs.reduce((a, b) => a + b.paid_amount, 0)),
            outstanding_balance: round2(fs.reduce((a, b) => a + b.outstanding_amount, 0)),
          };
        }),
    };
  },

  async generateDeviceKey(user: User): Promise<{ apiKey: string; prefix: string }> {
    const admin = requireAdminClient();
    const apiKey = `cp_live_${crypto.randomBytes(20).toString('hex')}`;
    const prefix = apiKey.slice(0, 14);
    const hash = crypto.createHash('sha256').update(apiKey).digest('hex');
    await admin.from('profiles').update({ device_api_key_hash: hash, device_api_key_prefix: prefix }).eq('id', user.id);
    await writeAuditLog(user, user.id, 'device_key_rotate', 'user', user.id, 'Rotated IoT device API key.');
    return { apiKey, prefix };
  },

  async listDeviceEvents(brokerId: string): Promise<DeviceEvent[]> {
    const admin = requireAdminClient();
    const { data } = await admin.from('device_events').select('*').eq('broker_id', brokerId).order('created_at', { ascending: false }).limit(50);
    return (data || []) as DeviceEvent[];
  },

  async getPlatformSettings() {
    const admin = requireAdminClient();
    const { data } = await admin.from('platform_settings').select('*').eq('id', 1).single();
    return (
      data || {
        project_name: 'COCOPULSE',
        default_coconut_rate: 15,
        currency: 'INR',
        alerts_enabled: true,
        updated_at: new Date().toISOString(),
      }
    );
  },

  async updatePlatformSettings(adminUser: User, patch: Record<string, unknown>) {
    const admin = requireAdminClient();
    const { data, error } = await admin.from('platform_settings').update(patch).eq('id', 1).select('*').single();
    if (error) throw new StoreError(error.message, 400);
    await writeAuditLog(adminUser, null, 'admin_settings_update', 'platform_settings', '1', 'Updated platform settings.');
    return data;
  },
};
