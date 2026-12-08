import React, { useEffect, useState } from 'react';
import { Check, GripVertical, Pin, Settings } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { LinkItem } from '../types';
import { getAvatarGradient, getSafeHostname, isSafeHttpUrl } from '../shared/url';

const CardIcon: React.FC<{ link: LinkItem; detailed: boolean }> = React.memo(({ link, detailed }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [link.icon]);
  const sizeClass = detailed ? 'w-9 h-9 rounded-xl' : 'w-8 h-8 rounded-lg';

  if (link.icon && !failed) {
    return (
      <div className={`${sizeClass} shrink-0 flex items-center justify-center bg-slate-100/90 dark:bg-white/[0.06] ring-1 ring-slate-200/70 dark:ring-white/10 overflow-hidden`}>
        <img src={link.icon} alt="" loading="lazy" decoding="async" className="w-5 h-5 object-contain" onError={() => setFailed(true)} />
      </div>
    );
  }

  return (
    <div className={`${sizeClass} shrink-0 flex items-center justify-center bg-gradient-to-br ${getAvatarGradient(link.title + link.url)} text-white text-sm font-bold uppercase shadow-sm`}>
      {link.title.charAt(0) || '?'}
    </div>
  );
});
CardIcon.displayName = 'CardIcon';

const CardContent: React.FC<{ link: LinkItem; detailed: boolean; showTooltip?: boolean }> = React.memo(
  ({ link, detailed, showTooltip }) => {
    const host = getSafeHostname(link.url)?.replace(/^www\./, '');
    return (
      <>
        <div className="flex items-center gap-3 w-full min-w-0">
          <CardIcon link={link} detailed={detailed} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3
                className={`truncate font-medium group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors ${
                  detailed ? 'text-[15px] text-slate-900 dark:text-slate-100' : 'text-sm text-slate-800 dark:text-slate-200'
                }`}
                title={link.title}
              >
                {link.title}
              </h3>
              {link.pinned && detailed && <Pin size={11} className="text-blue-500/70 fill-blue-500/70 shrink-0" />}
            </div>
            {detailed && host && (
              <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">{host}</div>
            )}
          </div>
        </div>
        {detailed && link.description && (
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2 mt-2.5">
            {link.description}
          </p>
        )}
        {showTooltip && !detailed && link.description && (
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-9 max-w-[220px] px-2.5 py-1 rounded-lg bg-slate-900/95 dark:bg-slate-700 text-white text-[11px] shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 truncate whitespace-nowrap">
            {link.description}
          </div>
        )}
      </>
    );
  }
);
CardContent.displayName = 'CardContent';

export const LinkCard: React.FC<{
  link: LinkItem;
  isDetailedView: boolean;
  isBatchEditMode: boolean;
  isSelected: boolean;
  isUnassignedHighlight: boolean;
  onToggleSelect: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, link: LinkItem) => void;
  onEdit: (link: LinkItem) => void;
}> = React.memo(
  ({ link, isDetailedView, isBatchEditMode, isSelected, isUnassignedHighlight, onToggleSelect, onContextMenu, onEdit }) => {
    const safeHref = isSafeHttpUrl(link.url) ? link.url : '#';
    const layoutClass = isDetailedView ? 'flex flex-col p-4 min-h-[108px]' : 'flex items-center p-3';
    const stateClass = isSelected
      ? '!border-rose-400 dark:!border-rose-500/70 !bg-rose-50/90 dark:!bg-rose-950/40 ring-2 ring-rose-500/20'
      : isUnassignedHighlight
        ? '!border-amber-300/80 dark:!border-amber-600/40 !bg-amber-50/70 dark:!bg-amber-950/20'
        : '';

    return (
      <div
        className={`group link-tile ${layoutClass} ${stateClass} ${isBatchEditMode ? 'cursor-pointer select-none' : ''}`}
        onClick={() => isBatchEditMode && onToggleSelect(link.id)}
        onContextMenu={(e) => onContextMenu(e, link)}
      >
        {isBatchEditMode ? (
          <div className={`flex flex-1 min-w-0 h-full ${isDetailedView ? 'flex-col' : 'items-center'}`}>
            <CardContent link={link} detailed={isDetailedView} />
            <div
              className={`absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                isSelected
                  ? 'bg-rose-500 text-white shadow-sm'
                  : 'border-2 border-slate-300 dark:border-slate-600 bg-white/80 dark:bg-slate-800/80'
              }`}
            >
              {isSelected && <Check size={12} strokeWidth={3} />}
            </div>
          </div>
        ) : (
          <>
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex flex-1 min-w-0 h-full ${isDetailedView ? 'flex-col' : 'items-center'}`}
              title={isDetailedView ? link.url : link.description || link.url}
            >
              <CardContent link={link} detailed={isDetailedView} showTooltip />
            </a>
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(link); }}
              className={`opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all p-1.5 rounded-lg bg-white/90 dark:bg-slate-800/90 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200/80 dark:border-white/10 shadow-sm absolute ${
                isDetailedView ? 'top-2.5 right-2.5' : 'top-1/2 -translate-y-1/2 right-2'
              }`}
              title="编辑"
              aria-label={`编辑 ${link.title}`}
            >
              <Settings size={14} />
            </button>
          </>
        )}
      </div>
    );
  }
);
LinkCard.displayName = 'LinkCard';

export const SortableLinkCard: React.FC<{ link: LinkItem; isDetailedView: boolean }> = React.memo(
  ({ link, isDetailedView }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: link.id });
    const style: React.CSSProperties = {
      transform: CSS.Transform.toString(transform),
      transition: isDragging ? 'none' : transition,
      opacity: isDragging ? 0.55 : 1,
      zIndex: isDragging ? 1000 : 'auto',
    };

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`group relative cursor-grab active:cursor-grabbing rounded-2xl border-2 border-dashed border-emerald-400/70 dark:border-emerald-500/50 bg-emerald-50/70 dark:bg-emerald-950/30 backdrop-blur-md transition-shadow ${
          isDragging ? 'shadow-2xl scale-[1.03]' : 'hover:shadow-md'
        } ${isDetailedView ? 'flex flex-col p-4 min-h-[108px]' : 'flex items-center p-3'}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={14} className="absolute top-2.5 right-2.5 text-emerald-500/70" />
        <CardContent link={link} detailed={isDetailedView} />
      </div>
    );
  }
);
SortableLinkCard.displayName = 'SortableLinkCard';
