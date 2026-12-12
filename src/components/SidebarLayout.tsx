import { useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Users,
  ScanEye,
  History,
  IndianRupee,
  FileText,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Plus,
} from 'lucide-react';
import { t } from '../lib/i18n.ts';
import type { NavPage, User } from '../types/index.ts';
import { CocoCountLogo } from './Logo.tsx';

interface SidebarLayoutProps {
  user: User;
  currentPage: NavPage;
  onNavigate: (page: NavPage) => void;
  onLogout: () => void;
  hasActiveSession?: boolean;
  children: ReactNode;
}

export function SidebarLayout({
  user,
  currentPage,
  onNavigate,
  onLogout,
  hasActiveSession = false,
  children,
}: SidebarLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: NavPage; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: t(user.language, 'navDashboard'), icon: LayoutDashboard },
    { id: 'farmers', label: t(user.language, 'navFarmers'), icon: Users },
    { id: 'counter', label: t(user.language, 'navCounter'), icon: ScanEye },
    { id: 'sessions', label: t(user.language, 'navSessions'), icon: History },
    { id: 'payments', label: t(user.language, 'navPayments'), icon: IndianRupee },
    { id: 'receipts', label: t(user.language, 'navReceipts'), icon: FileText },
    { id: 'reports', label: t(user.language, 'navReports'), icon: BarChart3 },
    { id: 'settings', label: t(user.language, 'navSettings'), icon: Settings },
  ];

  const activeNav = navItems.find((n) => n.id === currentPage) || navItems[0];

  const handleNavClick = (page: NavPage) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  const mobileBottomItems = navItems.slice(0, 5);

  return (
    <div className="min-h-screen flex bg-[#F6F8F7] dark:bg-[#0B1410] text-[#0F1F17] dark:text-[#ECF2EE]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-[#101C16] border-r border-[#E2EAE5] dark:border-[#1E3328] no-print z-30">
        <div className="h-16 px-6 flex items-center border-b border-[#E2EAE5] dark:border-[#1E3328]">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="focus:outline-none cursor-pointer"
          >
            <CocoCountLogo />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#143D2B] text-white'
                    : 'text-[#44594E] dark:text-[#A9BEB2] hover:bg-[#EEF4F0] dark:hover:bg-[#172820] hover:text-[#143D2B] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.id === 'counter' && hasActiveSession && (
                  <span
                    className={`ml-auto text-[11px] font-mono font-semibold ${
                      isActive ? 'text-[#BEF264]' : 'text-[#2E7D32] dark:text-[#84CC16]'
                    }`}
                  >
                    Active
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E2EAE5] dark:border-[#1E3328] space-y-3">
          <div className="px-2">
            <p className="text-sm font-semibold text-[#0F1F17] dark:text-white truncate">{user.name}</p>
            <p className="text-xs text-[#5C7065] dark:text-[#90A89B] truncate">{user.business_name}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-[#5C7065] dark:text-[#9CB3A6] hover:bg-[#F3F6F4] dark:hover:bg-[#192B22] hover:text-red-700 dark:hover:text-red-400 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{t(user.language, 'logout')}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[82vw] bg-white dark:bg-[#101C16] flex flex-col shadow-2xl">
            <div className="h-14 px-5 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <CocoCountLogo />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-[#5C7065] hover:text-[#0F1F17] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentPage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#143D2B] text-white'
                        : 'text-[#44594E] dark:text-[#A9BEB2] hover:bg-[#EEF4F0] dark:hover:bg-[#172820]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#E2EAE5] dark:border-[#1E3328]">
              <p className="text-sm font-semibold truncate">{user.name}</p>
              <p className="text-xs text-[#5C7065] dark:text-[#90A89B] truncate mb-3">{user.email}</p>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <LogOut className="w-4 h-4" />
                <span>{t(user.language, 'logout')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Bar (Clean Single-Row Contract) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 px-4 lg:px-8 flex items-center justify-between gap-4 bg-white/95 dark:bg-[#101C16]/95 backdrop-blur border-b border-[#E2EAE5] dark:border-[#1E3328] no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#44594E] dark:text-[#A9BEB2] hover:bg-[#EEF4F0] dark:hover:bg-[#172820]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#6A7F73] dark:text-[#86A092] whitespace-nowrap">
                {user.business_name}
              </span>
              <span className="hidden sm:inline text-[#B9C9BF] dark:text-[#334D3F]">/</span>
              <h1 className="font-display text-base lg:text-lg font-bold text-[#0F1F17] dark:text-white truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('counter')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{hasActiveSession ? 'Resume Harvest' : t(user.language, 'startCounting')}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Compact Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile Quick Navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white dark:bg-[#101C16] border-t border-[#E2EAE5] dark:border-[#1E3328] grid grid-cols-5 no-print"
        >
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-[#143D2B] dark:text-[#84CC16]'
                    : 'text-[#6A7F73] dark:text-[#8CA396]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-[64px]">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
