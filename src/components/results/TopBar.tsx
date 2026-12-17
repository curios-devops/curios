import { Clock, Search, Image, Video, Newspaper, ArrowLeft, MessagesSquare } from 'lucide-react';
import type { ReactNode } from 'react';
import { useGoBack } from '../../hooks/useGoBack.ts';
import ShareMenu from '../ShareMenu';
import PillTabs from '../common/PillTabs.tsx';
import { useTranslation } from '../../hooks/useTranslation.ts';

interface TopBarProps {
  query: string;
  timeAgo: string;
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  shareUrl?: string;
  shareTitle?: string;
  shareText?: string;
  images?: Array<{ url: string; alt?: string }>;
  // When provided, renders this instead of the Share button (Fast Search uses
  // it for the Ask Deeper toggle, since its own DynamicShareRow replaces Share).
  rightSlot?: ReactNode;
  // Search's Social tab: present only while the social sources have results.
  showSocial?: boolean;
}

export default function TopBar({
  query,
  timeAgo,
  activeTab = 'answer',
  onTabChange,
  shareUrl = '',
  shareTitle = '',
  shareText = '',
  images,
  rightSlot,
  showSocial = false
}: TopBarProps) {
  const goBack = useGoBack();
  const { t } = useTranslation();
  
  const tabs = [
    { id: 'answer', label: t('tabOverview'), icon: Search },
    { id: 'images', label: t('images'), icon: Image },
    ...(showSocial ? [{ id: 'social', label: t('social'), icon: MessagesSquare }] : []),
    { id: 'videos', label: t('tabVideos'), icon: Video },
    { id: 'news', label: t('sources'), icon: Newspaper },
  ];

  return (
    <div className="sticky top-0 bg-white/80 dark:bg-night-900 backdrop-blur-sm border-b border-gray-200 dark:border-gray-800 z-10 transition-colors duration-200">
      {/* Top row with back arrow, query title and time */}
      <div className="px-4 sm:px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-4 flex-1 min-w-0 mr-2">
            <button 
              onClick={goBack}
              className="transition-colors p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer flex-shrink-0"
              style={{ color: 'var(--accent-primary)' }}
              onMouseEnter={(e) => e.currentTarget.style.opacity = '0.8'}
              onMouseLeave={(e) => e.currentTarget.style.opacity = '1'}
            >
              <ArrowLeft size={20} />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white break-words max-h-24 overflow-y-auto pr-1">{query}</h1>
            <div className="hidden sm:flex items-center gap-1.5 text-gray-500 dark:text-gray-400 flex-shrink-0">
              <Clock size={14} />
              <span className="text-xs">{timeAgo}</span>
            </div>
          </div>
          {rightSlot ?? (
            <ShareMenu
              url={shareUrl}
              title={shareTitle}
              text={shareText}
              query={query}
              images={images}
            />
          )}
        </div>
      </div>
      
      {/* Tab navigation — the default pill tabs (DESIGN.md → Components) */}
      {onTabChange && (
        <div className="px-4 sm:px-6 pb-3">
          <div className="max-w-7xl mx-auto">
            <PillTabs tabs={tabs} active={activeTab} onChange={onTabChange} />
          </div>
        </div>
      )}
    </div>
  );
}