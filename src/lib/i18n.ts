export type LanguageCode = 'en' | 'ta';

const translations = {
  en: {
    brandTagline: 'Smart Counting. Transparent Harvesting.',
    navDashboard: 'Dashboard',
    navFarmers: 'Farmers',
    navCounter: 'AI Counter',
    navSessions: 'Harvest History',
    navPayments: 'Payments',
    navReceipts: 'Receipts',
    navReports: 'Reports',
    navSettings: 'Settings',
    startCounting: 'Start Counting',
    addFarmer: 'Add Farmer',
    logout: 'Sign Out',
    totalFarmers: 'Registered Farmers',
    coconutsToday: 'Coconuts Today',
    coconutsMonth: 'Coconuts This Month',
    totalPayment: 'Total Harvest Value',
    pendingPayments: 'Pending Balance',
    completedSessions: 'Completed Sessions',
  },
  ta: {
    brandTagline: 'திறமையான எண்ணிக்கை. வெளிப்படையான அறுவடை.',
    navDashboard: 'முகப்பு',
    navFarmers: 'விவசாயிகள்',
    navCounter: 'AI எண்ணிக்கை',
    navSessions: 'அறுவடை வரலாறு',
    navPayments: 'கொடுப்பனவுகள்',
    navReceipts: 'ரசீதுகள்',
    navReports: 'அறிக்கைகள்',
    navSettings: 'அமைப்புகள்',
    startCounting: 'எண்ணிக்கை தொடங்கு',
    addFarmer: 'விவசாயி சேர்க்க',
    logout: 'வெளியேறு',
    totalFarmers: 'பதிவு செய்யப்பட்ட விவசாயிகள்',
    coconutsToday: 'இன்றைய தேங்காய்கள்',
    coconutsMonth: 'இந்த மாத தேங்காய்கள்',
    totalPayment: 'மொத்த அறுவடை மதிப்பு',
    pendingPayments: 'நிலுவைத் தொகை',
    completedSessions: 'முடிந்த அறுவடைகள்',
  },
} as const;

export type TranslationKey = keyof typeof translations.en;

export function t(lang: LanguageCode | undefined, key: TranslationKey): string {
  const locale = lang === 'ta' ? 'ta' : 'en';
  return translations[locale][key] || translations.en[key];
}
