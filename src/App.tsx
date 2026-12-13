import { useEffect, useState, useCallback } from 'react';
import { AuthView } from './components/AuthView.tsx';
import { CounterView } from './components/CounterView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { FarmersView } from './components/FarmersView.tsx';
import { PaymentsView } from './components/PaymentsView.tsx';
import { ReceiptModal } from './components/ReceiptModal.tsx';
import { ReceiptsView } from './components/ReceiptsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SessionsHistoryView } from './components/SessionsHistoryView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SidebarLayout } from './components/SidebarLayout.tsx';
import { ToastContainer, type ToastMessage } from './components/Toast.tsx';
import { AdminBrokersUsersView } from './components/admin/AdminBrokersUsersView.tsx';
import { AdminDashboardView } from './components/admin/AdminDashboardView.tsx';
import { AdminFarmersFarmsView } from './components/admin/AdminFarmersFarmsView.tsx';
import { AdminMediaLibraryView } from './components/admin/AdminMediaLibraryView.tsx';
import { AdminOperationsView } from './components/admin/AdminOperationsView.tsx';
import { AdminPaymentsReportsView } from './components/admin/AdminPaymentsReportsView.tsx';
import { AdminSessionsRecordsView } from './components/admin/AdminSessionsRecordsView.tsx';
import { apiRequest, setMemoryToken } from './lib/api.ts';
import type { Capabilities, HarvestingSession, NavPage, User } from './types/index.ts';

const DEFAULT_CAPABILITIES: Capabilities = {
  geminiConfigured: false,
  customYoloConfigured: false,
  supabaseConnected: false,
  supabaseUrl: 'https://blkchxzzvqbvoiaspvhm.supabase.co',
  storageMode: 'local_server_fallback',
  needsAdminBootstrap: false,
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities>(DEFAULT_CAPABILITIES);
  const [authChecked, setAuthChecked] = useState(false);

  const [currentPage, setCurrentPage] = useState<NavPage>('dashboard');
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [preselectedFarmerId, setPreselectedFarmerId] = useState<string | null>(null);
  const [openAddFarmerModal, setOpenAddFarmerModal] = useState(false);
  const [receiptSession, setReceiptSession] = useState<HarvestingSession | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Sync light / dark theme class on document root
  useEffect(() => {
    const root = document.documentElement;
    if (user?.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [user?.theme]);

  // Restore persistent session via HttpOnly cookie & check live capabilities
  useEffect(() => {
    apiRequest<{ user: User; capabilities: Capabilities }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setCapabilities(res.capabilities);
        setCurrentPage(res.user.role === 'super_admin' ? 'admin_dashboard' : 'dashboard');
      })
      .catch(() => {
        setUser(null);
        return apiRequest<{ capabilities: Capabilities }>('/api/health')
          .then((h) => {
            if (h.capabilities) setCapabilities(h.capabilities);
          })
          .catch(() => {});
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  const handleAuthenticated = (authedUser: User, nextCaps?: Capabilities) => {
    setUser(authedUser);
    if (nextCaps) setCapabilities(nextCaps);
    setCurrentPage(authedUser.role === 'super_admin' ? 'admin_dashboard' : 'dashboard');
    addToast('success', `Welcome back, ${authedUser.name}.`);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local state regardless
    }
    setMemoryToken(null);
    setUser(null);
    setHasActiveSession(false);
    setReceiptSession(null);
    setCurrentPage('dashboard');
    apiRequest<{ capabilities: Capabilities }>('/api/health')
      .then((h) => {
        if (h.capabilities) setCapabilities(h.capabilities);
      })
      .catch(() => {});
  };

  const handleStartCountingForFarmer = (farmerId: string) => {
    setPreselectedFarmerId(farmerId);
    setCurrentPage('counter');
  };

  const handleQuickAddFarmer = () => {
    setOpenAddFarmerModal(true);
    setCurrentPage('farmers');
  };

  const handleNavigate = (page: NavPage) => {
    // Enforce strict separation: Super Admin accesses only Admin Panel; Brokers access only Broker Panel
    if (page.startsWith('admin_') && user?.role !== 'super_admin') {
      addToast('error', 'Super Admin authorization required.');
      setCurrentPage('dashboard');
      return;
    }
    if (!page.startsWith('admin_') && user?.role === 'super_admin') {
      setCurrentPage('admin_dashboard');
      return;
    }
    setCurrentPage(page);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8F7] dark:bg-[#0B1410]">
        <div className="text-sm font-medium text-[#5C7065] dark:text-[#8FA89A]">
          Loading COCOPULSE workspace...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthView capabilities={capabilities} onAuthenticated={handleAuthenticated} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const isSuperAdmin = user.role === 'super_admin';

  return (
    <>
      <SidebarLayout
        user={user}
        currentPage={currentPage}
        onNavigate={handleNavigate}
        onLogout={() => void handleLogout()}
        hasActiveSession={hasActiveSession}
      >
        {/* CENTRALIZED SUPER ADMIN PANEL ROUTES (strictly super_admin) */}
        {isSuperAdmin && currentPage === 'admin_dashboard' && (
          <AdminDashboardView onNavigate={handleNavigate} />
        )}
        {isSuperAdmin && currentPage === 'admin_brokers' && (
          <AdminBrokersUsersView mode="brokers" onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_users' && (
          <AdminBrokersUsersView mode="users" onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_farmers' && (
          <AdminFarmersFarmsView mode="farmers" onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_farms' && (
          <AdminFarmersFarmsView mode="farms" onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_sessions' && (
          <AdminSessionsRecordsView
            mode="sessions"
            onOpenReceipt={setReceiptSession}
            onToast={addToast}
          />
        )}
        {isSuperAdmin && currentPage === 'admin_records' && (
          <AdminSessionsRecordsView
            mode="records"
            onOpenReceipt={setReceiptSession}
            onToast={addToast}
          />
        )}
        {isSuperAdmin && currentPage === 'admin_payments' && (
          <AdminPaymentsReportsView mode="payments" user={user} onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_reports' && (
          <AdminPaymentsReportsView mode="reports" user={user} onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_media' && (
          <AdminMediaLibraryView onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_alerts' && (
          <AdminOperationsView mode="alerts" onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_logs' && (
          <AdminOperationsView mode="logs" onToast={addToast} />
        )}
        {isSuperAdmin && currentPage === 'admin_settings' && (
          <AdminOperationsView mode="settings" onToast={addToast} />
        )}

        {/* EXISTING BROKER PANEL ROUTES (100% PRESERVED FOR BROKER ACCOUNTS) */}
        {!isSuperAdmin && currentPage === 'dashboard' && (
          <DashboardView
            user={user}
            onNavigate={handleNavigate}
            onOpenReceipt={setReceiptSession}
            onStartQuickFarmer={handleQuickAddFarmer}
            onToast={addToast}
            onActiveSessionChange={setHasActiveSession}
          />
        )}

        {!isSuperAdmin && currentPage === 'farmers' && (
          <FarmersView
            user={user}
            openAddOnMount={openAddFarmerModal}
            onConsumeOpenAdd={() => setOpenAddFarmerModal(false)}
            onStartCountingForFarmer={handleStartCountingForFarmer}
            onOpenReceipt={setReceiptSession}
            onToast={addToast}
          />
        )}

        {!isSuperAdmin && currentPage === 'counter' && (
          <CounterView
            preselectedFarmerId={preselectedFarmerId}
            onClearPreselectedFarmer={() => setPreselectedFarmerId(null)}
            capabilities={capabilities}
            onOpenReceipt={setReceiptSession}
            onGoToPayments={() => handleNavigate('payments')}
            onGoToAddFarmer={handleQuickAddFarmer}
            onToast={addToast}
            onActiveSessionChange={setHasActiveSession}
          />
        )}

        {!isSuperAdmin && currentPage === 'sessions' && (
          <SessionsHistoryView onOpenReceipt={setReceiptSession} onToast={addToast} />
        )}

        {!isSuperAdmin && currentPage === 'payments' && (
          <PaymentsView onOpenReceipt={setReceiptSession} onToast={addToast} />
        )}

        {!isSuperAdmin && currentPage === 'receipts' && (
          <ReceiptsView user={user} onOpenReceipt={setReceiptSession} onToast={addToast} />
        )}

        {!isSuperAdmin && currentPage === 'reports' && <ReportsView user={user} onToast={addToast} />}

        {!isSuperAdmin && currentPage === 'settings' && (
          <SettingsView user={user} onUserUpdated={setUser} onToast={addToast} />
        )}
      </SidebarLayout>

      {receiptSession && (
        <ReceiptModal
          session={receiptSession}
          broker={user}
          onClose={() => setReceiptSession(null)}
          onToast={addToast}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
