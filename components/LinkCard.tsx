import React, { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { LinkItem } from '../types';
import { isSafeHttpUrl } from '../shared/url';

interface CardBodyProps {
  link: LinkItem;
  isDetailedView: boolean;
  showSimpleTooltip?: boolean;
}

const LinkCardBody: React.FC<CardBodyProps> = React.memo(
  ({ link, isDetailedView, showSimpleTooltip = false }) => {
    const [imgFailed, setImgFailed] = useState(false);

    useEffect(() => {
      setImgFailed(false);
    }, [link.icon]);

    return (
      <>
        <div className="flex items-center gap-3 w-full">
          <div
            className={`text-blue-600 dark:text-blue-400 flex items-center justify-center text-sm font-bold uppercase shrink-0 ${
              isDetailedView
                ? 'w-8 h-8 rounded-xl bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-700 dark:to-slate-800'
                : 'w-8 h-8 rounded-lg bg-slate-50 dark:bg-slate-700'
            }`}
          >
            {link.icon && !imgFailed ? (
              <img
                src={link.icon}
                alt=""
                loading="lazy"
                decoding="async"
                className="w-5 h-5 object-contain"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <span>{link.title.charAt(0) || '?'}</span>
            )}
          </div>
          <h3
            className={`truncate whitespace-nowrap overflow-hidden text-ellipsis group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors ${
              isDetailedView
                ? 'text-base text-slate-900 dark:text-slate-100'
                : 'text-sm font-medium text-slate-800 dark:text-slate-200'
            }`}
            title={link.title}
          >
            {link.title}
          </h3>
        </div>

        {isDetailedView && link.description && (
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2 mt-2">
            {link.description}
          </p>
        )}

        {showSimpleTooltip && !isDetailedView && link.description && (
          <div className="tooltip-custom absolute left-0 -top-8 w-max max-w-[200px] bg-black text-white text-xs p-2 rounded opacity-0 invisible group-hover:visible group-hover:opacity-100 transition-all z-20 pointer-events-none truncate">
            {link.description}
          </div>
        )}
      </>
    );
  }
);

LinkCardBody.displayName = 'LinkCardBody';

export interface LinkCardProps {
  link: LinkItem;
  isDetailedView: boolean;
  isBatchEditMode: boolean;
  isSelected: boolean;
  isUnassignedHighlight: boolean;
  onToggleSelect: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, link: LinkItem) => void;
  onEdit: (link: LinkItem) => void;
}

export const LinkCard: React.FC<LinkCardProps> = React.memo(
  ({
    link,
    isDetailedView,
    isBatchEditMode,
    isSelected,
    isUnassignedHighlight,
    onToggleSelect,
    onContextMenu,
    onEdit,
  }) => {
    const safeHref = isSafeHttpUrl(link.url) ? link.url : '#';

    return (
      <div
        className={`group relative transition-all duration-200 hover:shadow-lg hover:shadow-blue-100/50 dark:hover:shadow-blue-900/20 ${
          isSelected
            ? 'bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800'
            : isUnassignedHighlight
              ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800/50 hover:bg-amber-100 dark:hover:bg-amber-900/30'
              : 'bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 border-slate-200 dark:border-slate-700'
        } ${isBatchEditMode ? 'cursor-pointer' : ''} ${
          isDetailedView
            ? 'flex flex-col rounded-2xl border shadow-sm p-4 min-h-[100px] hover:border-blue-400 dark:hover:border-blue-500'
            : 'flex items-center justify-between rounded-xl border shadow-sm p-3 hover:border-blue-300 dark:hover:border-blue-600'
        }`}
        onClick={() => isBatchEditMode && onToggleSelect(link.id)}
        onContextMenu={(e) => onContextMenu(e, link)}
      >
        {isBatchEditMode ? (
          <div
            className={`flex flex-1 min-w-0 overflow-hidden h-full ${
              isDetailedView ? 'flex-col' : 'items-center'
            }`}
          >
            <LinkCardBody link={link} isDetailedView={isDetailedView} />
          </div>
        ) : (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex flex-1 min-w-0 overflow-hidden h-full ${
              isDetailedView ? 'flex-col' : 'items-center'
            }`}
            title={isDetailedView ? link.url : link.description || link.url}
          >
            <LinkCardBody link={link} isDetailedView={isDetailedView} showSimpleTooltip />
          </a>
        )}

        {!isBatchEditMode && (
          <div
            className={`flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity bg-blue-50/90 dark:bg-blue-900/40 backdrop-blur-sm rounded-md p-1 absolute ${
              isDetailedView ? 'top-3 right-3' : 'top-1/2 -translate-y-1/2 right-2'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onEdit(link);
              }}
              className="p-1 text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md"
              title="编辑"
              aria-label={`编辑 ${link.title}`}
            >
              <Settings size={15} />
            </button>
          </div>
        )}
      </div>
    );
  }
);

LinkCard.displayName = 'LinkCard';

export interface SortableLinkCardProps {
  link: LinkItem;
  isDetailedView: boolean;
}

export const SortableLinkCard: React.FC<SortableLinkCardProps> = React.memo(
  ({ link, isDetailedView }) => {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({ id: link.id });

    const style: React.CSSProperties = {
      transform: CSS.Transform.toString(transform),
      transition: isDragging ? 'none' : transition,
      opacity: isDragging ? 0.5 : 1,
      zIndex: isDragging ? 1000 : 'auto',
    };

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`group relative transition-all duration-200 cursor-grab active:cursor-grabbing min-w-0 max-w-full overflow-hidden bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800 hover:shadow-lg hover:shadow-green-100/50 dark:hover:shadow-green-900/20 ${
          isDragging ? 'shadow-2xl scale-105' : ''
        } ${
          isDetailedView
            ? 'flex flex-col rounded-2xl border shadow-sm p-4 min-h-[100px] hover:border-green-400 dark:hover:border-green-500'
            : 'flex items-center rounded-xl border shadow-sm p-3 hover:border-green-300 dark:hover:border-green-600'
        }`}
        {...attributes}
        {...listeners}
      >
        <div
          className={`flex flex-1 min-w-0 overflow-hidden ${
            isDetailedView ? 'flex-col' : 'items-center gap-3'
          }`}
        >
          <LinkCardBody link={link} isDetailedView={isDetailedView} />
        </div>
      </div>
    );
  }
);

SortableLinkCard.displayName = 'SortableLinkCard';
