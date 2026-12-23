import { Moon, Sun } from 'lucide-react';
import type { AppSection } from '../types';

interface HeaderProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onGoHome: () => void;
  historyCount: number;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export function Header({
  activeSection,
  onSelectSection,
  onGoHome,
  historyCount,
  darkMode,
  onToggleTheme,
}: HeaderProps) {
  const navItems: Array<{ id: AppSection; label: string }> = [
    { id: 'browser', label: 'Browser' },
    { id: 'history', label: historyCount > 0 ? `History (${historyCount})` : 'History' },
    { id: 'deploy', label: 'Deploy Guide' },
  ];

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-[#E4E7EC] dark:border-[#232A38] bg-white/95 dark:bg-[#121721]/95 backdrop-blur-sm">
      <div className="h-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={onGoHome}
          className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded-sm"
        >
          Relay
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="flex items-center gap-6 sm:gap-7 h-full" aria-label="Primary navigation">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                  isActive
                    ? 'text-[#0F172A] dark:text-[#F1F5F9]'
                    : 'text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1D4ED8] dark:bg-[#3B82F6]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary utility button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center justify-center gap-2 h-9 px-3 text-xs font-medium rounded-md border border-[#E4E7EC] dark:border-[#232A38] text-[#334155] dark:text-[#CBD5E1] bg-[#F8F9FB] dark:bg-[#0B0E14] hover:border-[#CBD5E1] dark:hover:border-[#3B4457] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
