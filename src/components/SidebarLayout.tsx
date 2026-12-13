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
  Shield,
  Building2,
  Sprout,
  ClipboardList,
  FileImage,
  AlertTriangle,
  ScrollText,
  UserCog,
} from 'lucide-react';
import { t } from '../lib/i18n.ts';
import type { NavPage, User } from '../types/index.ts';
import { CocoCountLogo } from './Logo.tsx';
import { WorkspaceBackdrop } from './WorkspaceBackdrop.tsx';

interface SidebarLayoutProps {
  user: User;
  currentPage: NavPage;
  onNavigate: (page: NavPage) => void;
  onLogout: () => void;
  hasActiveSession?: boolean;
  children: ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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
  const isSuperAdmin = user.role === 'super_admin';

  const brokerNavItems: Array<{ id: NavPage; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: t(user.language, 'navDashboard'), icon: LayoutDashboard },
    { id: 'farmers', label: t(user.language, 'navFarmers'), icon: Users },
    { id: 'counter', label: t(user.language, 'navCounter'), icon: ScanEye },
    { id: 'sessions', label: t(user.language, 'navSessions'), icon: History },
    { id: 'payments', label: t(user.language, 'navPayments'), icon: IndianRupee },
    { id: 'receipts', label: t(user.language, 'navReceipts'), icon: FileText },
    { id: 'reports', label: t(user.language, 'navReports'), icon: BarChart3 },
    { id: 'settings', label: t(user.language, 'navSettings'), icon: Settings },
  ];

  const adminNavItems: Array<{ id: NavPage; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'admin_dashboard', label: 'Admin Dashboard', icon: Shield },
    { id: 'admin_brokers', label: 'All Brokers', icon: Building2 },
    { id: 'admin_farmers', label: 'All Farmers', icon: Users },
    { id: 'admin_farms', label: 'All Farms', icon: Sprout },
    { id: 'admin_sessions', label: 'Harvest Sessions', icon: History },
    { id: 'admin_records', label: 'Harvest Records', icon: ClipboardList },
    { id: 'admin_payments', label: 'All Payments', icon: IndianRupee },
    { id: 'admin_media', label: 'Media Library', icon: FileImage },
    { id: 'admin_reports', label: 'Admin Reports', icon: BarChart3 },
    { id: 'admin_alerts', label: 'Alerts', icon: AlertTriangle },
    { id: 'admin_logs', label: 'Activity Logs', icon: ScrollText },
    { id: 'admin_users', label: 'User Management', icon: UserCog },
    { id: 'admin_settings', label: 'Admin Settings', icon: Settings },
  ];

  const allNavItems = isSuperAdmin ? adminNavItems : brokerNavItems;
  const activeNav = allNavItems.find((n) => n.id === currentPage) || allNavItems[0];

  const handleNavClick = (page: NavPage) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  const mobileBottomItems = isSuperAdmin
    ? [adminNavItems[0], adminNavItems[2], adminNavItems[4], adminNavItems[6], adminNavItems[7]]
    : brokerNavItems.slice(0, 5);
  const initials = getInitials(user.name);

  const renderNavLinks = (items: typeof brokerNavItems, compact = false) =>
    items.map((item) => {
      const Icon = item.icon;
      const isActive = currentPage === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => handleNavClick(item.id)}
          className={`w-full flex items-center gap-3 px-3.5 ${compact ? 'py-2' : 'py-2.5'} rounded-xl text-sm transition-all duration-150 cursor-pointer whitespace-nowrap ${
            isActive
              ? 'bg-gradient-to-r from-[#84CC16] to-[#65A30D] text-[#071A12] font-bold shadow-[0_8px_20px_-8px_rgba(132,204,22,0.55)]'
              : 'text-[#B2CCBE] font-medium hover:bg-white/[0.07] hover:text-white'
          }`}
        >
          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#071A12]' : 'text-[#84CC16]'}`} />
          <span className="truncate">{item.label}</span>
          {item.id === 'counter' && hasActiveSession && (
            <span
              className={`ml-auto text-[11px] font-mono font-semibold ${
                isActive ? 'text-[#071A12]' : 'text-[#BEF264]'
              }`}
            >
              Active
            </span>
          )}
        </button>
      );
    });

  return (
    <div className="coco-workspace relative min-h-screen flex text-[#0F1F17] dark:text-[#ECF2EE]">
      {/* Rich Layered Botanical & Topographic Workspace Backdrop */}
      <WorkspaceBackdrop />

      {/* Desktop Executive Deep-Canopy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-gradient-to-b from-[#071A12] via-[#0C291C] to-[#06150E] text-white border-r border-[#1E4735]/70 shadow-[6px_0_28px_-10px_rgba(4,16,11,0.45)] no-print z-30">
        {/* Subtle Ambient Top Canopy Sheen */}
        <div
          className="pointer-events-none absolute top-0 inset-x-0 h-44 opacity-60"
          style={{
            background:
              'radial-gradient(ellipse at 30% 0%, rgba(132, 204, 22, 0.18) 0%, rgba(46, 125, 50, 0.05) 55%, transparent 80%)',
          }}
          aria-hidden="true"
        />

        <div className="relative h-16 px-6 flex items-center border-b border-white/10">
          <button
            type="button"
            onClick={() => handleNavClick(isSuperAdmin ? 'admin_dashboard' : 'dashboard')}
            className="focus:outline-none cursor-pointer"
          >
            <CocoCountLogo inverted />
          </button>
        </div>

        <nav
          className="relative flex-1 px-3 py-4 space-y-1 overflow-y-auto"
          aria-label="Primary Navigation"
        >
          {isSuperAdmin ? (
            <>
              <div className="px-3.5 pt-1 pb-1.5 text-[10px] font-mono font-bold uppercase tracking-widest text-[#BEF264]/80">
                Super Admin Panel
              </div>
              {renderNavLinks(adminNavItems, true)}
            </>
          ) : (
            renderNavLinks(brokerNavItems, false)
          )}
        </nav>

        <div className="relative p-4 border-t border-white/10 space-y-3 bg-[#05130D]/60">
          <div className="flex items-center gap-3 px-2 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.07]">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#2E7D32] to-[#143D2B] border border-[#84CC16]/35 flex items-center justify-center font-display text-xs font-bold text-[#BEF264] shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user.name}</p>
              <p className="text-xs text-[#91B2A0] truncate">
                {isSuperAdmin ? 'Super Admin' : user.business_name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-[#A7C4B5] hover:bg-red-500/15 hover:text-red-300 transition-colors cursor-pointer"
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
            className="fixed inset-0 bg-black/55"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[82vw] bg-gradient-to-b from-[#071A12] via-[#0C291C] to-[#06150E] text-white flex flex-col shadow-2xl border-r border-white/10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-white/10">
              <CocoCountLogo inverted />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-[#A7C4B5] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {isSuperAdmin ? (
                <>
                  <div className="px-3.5 pt-1 pb-1 text-[10px] font-mono font-bold uppercase tracking-widest text-[#BEF264]/80">
                    Super Admin Panel
                  </div>
                  {renderNavLinks(adminNavItems, true)}
                </>
              ) : (
                renderNavLinks(brokerNavItems, true)
              )}
            </nav>
            <div className="p-4 border-t border-white/10 bg-[#05130D]/60">
              <p className="text-sm font-semibold truncate text-white">{user.name}</p>
              <p className="text-xs text-[#91B2A0] truncate mb-3">{user.email}</p>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium text-red-300 hover:bg-red-500/15"
              >
                <LogOut className="w-4 h-4" />
                <span>{t(user.language, 'logout')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="relative z-10 flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Clean Executive Top Bar */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 px-4 lg:px-8 flex items-center justify-between gap-4 bg-white/95 dark:bg-[#0B1912]/95 border-b border-[#D5E3DA] dark:border-[#1D3529] shadow-[0_4px_18px_-12px_rgba(11,38,27,0.18)] no-print">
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
              <span className="hidden sm:inline text-[#5C7065] dark:text-[#86A092] whitespace-nowrap font-medium">
                {user.business_name}
              </span>
              <span className="hidden sm:inline text-[#B9C9BF] dark:text-[#334D3F]">/</span>
              <h1 className="font-display text-base lg:text-lg font-bold text-[#0F1F17] dark:text-white truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isSuperAdmin ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#ECF7EE] dark:bg-[#152B1F] border border-[#C5E3CB] dark:border-[#245339] text-[#143D2B] dark:text-[#BEF264] text-xs font-semibold whitespace-nowrap">
                <Shield className="w-3.5 h-3.5 shrink-0" />
                Super Admin Console
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('counter')}
                className="coco-btn-emerald inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0 text-[#BEF264]" />
                <span>{hasActiveSession ? 'Resume Harvest' : t(user.language, 'startCounting')}</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Compact Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile Quick Navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-[#081C13] border-t border-[#1E4735] grid grid-cols-5 no-print"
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
                  isActive ? 'text-[#BEF264]' : 'text-[#8FAEA0]'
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
