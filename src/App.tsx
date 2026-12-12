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
import { apiRequest, setMemoryToken } from './lib/api.ts';
import type { Capabilities, HarvestingSession, NavPage, User } from './types/index.ts';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities>({
    geminiConfigured: true,
    customYoloConfigured: false,
  });
  const [authChecked, setAuthChecked] = useState(false);

  const [currentPage, setCurrentPage] = useState<NavPage>('dashboard');
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [preselectedFarmerId, setPreselectedFarmerId] = useState<number | null>(null);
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

  // Restore persistent broker session via HttpOnly cookie
  useEffect(() => {
    apiRequest<{ user: User; capabilities: Capabilities }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setCapabilities(res.capabilities);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  const handleAuthenticated = (authedUser: User) => {
    setUser(authedUser);
    setCurrentPage('dashboard');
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
  };

  const handleStartCountingForFarmer = (farmerId: number) => {
    setPreselectedFarmerId(farmerId);
    setCurrentPage('counter');
  };

  const handleQuickAddFarmer = () => {
    setOpenAddFarmerModal(true);
    setCurrentPage('farmers');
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
        <AuthView onAuthenticated={handleAuthenticated} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <SidebarLayout
        user={user}
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        onLogout={() => void handleLogout()}
        hasActiveSession={hasActiveSession}
      >
        {currentPage === 'dashboard' && (
          <DashboardView
            user={user}
            onNavigate={setCurrentPage}
            onOpenReceipt={setReceiptSession}
            onStartQuickFarmer={handleQuickAddFarmer}
            onToast={addToast}
            onActiveSessionChange={setHasActiveSession}
          />
        )}

        {currentPage === 'farmers' && (
          <FarmersView
            user={user}
            openAddOnMount={openAddFarmerModal}
            onConsumeOpenAdd={() => setOpenAddFarmerModal(false)}
            onStartCountingForFarmer={handleStartCountingForFarmer}
            onOpenReceipt={setReceiptSession}
            onToast={addToast}
          />
        )}

        {currentPage === 'counter' && (
          <CounterView
            preselectedFarmerId={preselectedFarmerId}
            onClearPreselectedFarmer={() => setPreselectedFarmerId(null)}
            capabilities={capabilities}
            onOpenReceipt={setReceiptSession}
            onGoToPayments={() => setCurrentPage('payments')}
            onGoToAddFarmer={handleQuickAddFarmer}
            onToast={addToast}
            onActiveSessionChange={setHasActiveSession}
          />
        )}

        {currentPage === 'sessions' && (
          <SessionsHistoryView onOpenReceipt={setReceiptSession} onToast={addToast} />
        )}

        {currentPage === 'payments' && (
          <PaymentsView onOpenReceipt={setReceiptSession} onToast={addToast} />
        )}

        {currentPage === 'receipts' && (
          <ReceiptsView user={user} onOpenReceipt={setReceiptSession} onToast={addToast} />
        )}

        {currentPage === 'reports' && <ReportsView user={user} onToast={addToast} />}

        {currentPage === 'settings' && (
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
