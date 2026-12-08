import React, { useMemo, useState } from 'react';
import {
  AlertCircle, Archive, AtSign, Bell, Bike, Book, Bookmark, BookOpen, Bot, Briefcase,
  Calendar, Camera, Car, Check, ChevronDown, ChevronUp, Circle, Clock, Cloud, CloudRain,
  CloudSnow, Code, Columns, Compass, Copy, Cpu, CreditCard, Database, Download, Edit,
  ExternalLink, File, FileText, Film, Filter, Flag, Flame, Folder, Gamepad2, Github,
  Gitlab, Globe, GraduationCap, Grid, Hash, Headphones, Heart, Hexagon, Highlighter, Home,
  Image, Info, Layers, Layout, LayoutGrid, Link, List, Lock, Mail, MapPin, Menu,
  MessageCircle, MessageSquare, Mic, Minus, Moon, MoreVertical, Music, Newspaper, Package,
  Palette, Pause, PenTool, Percent, Phone, Plane, Play, Plus, Rocket, Search, Send, Server,
  Settings, Share, Shield, Ship, ShoppingCart, Sidebar, Sparkles, Square, Star, Store, Sun,
  Tag, Target, Terminal, Thermometer, Train, Trash2, Triangle, Truck, Tv, Type, Upload,
  User, Users, Video, Volume2, Wifi, Wind, Wrench, X, Zap, type LucideIcon,
} from 'lucide-react';

export const ICON_MAP: Record<string, LucideIcon> = {
  Star, Heart, Bookmark, Flag, Tag, Hash, Home, User, Users, Settings, Bell, Mail,
  Calendar, Clock, MapPin, Phone, Camera, Image, Folder, File, Archive, Trash2, Download,
  Upload, Search, Filter, Menu, MoreVertical, ChevronDown, ChevronUp, Plus, Minus, X, Check,
  AlertCircle, Info, Edit, Copy, Share, Link, ExternalLink, Lock, Shield, Code, Terminal,
  Database, Server, Cloud, Wifi, Cpu, Wrench, Bot, Sparkles, Globe, Compass, Newspaper,
  Gamepad2, Palette, ShoppingCart, CreditCard, Package, Truck, Store, Briefcase,
  GraduationCap, Music, Play, Pause, Volume2, Headphones, Mic, Video, Film, Tv, Book,
  BookOpen, FileText, PenTool, Highlighter, Type, Layout, LayoutGrid, Grid, List, Columns,
  Sidebar, Layers, Circle, Square, Triangle, Hexagon, Zap, Target, Flame, Rocket, Plane,
  Car, Bike, Ship, Train, Moon, Sun, CloudRain, CloudSnow, Wind, Thermometer, Github,
  Gitlab, MessageSquare, MessageCircle, Send, AtSign, Percent,
};

export const ICON_NAMES = Object.keys(ICON_MAP);
const LOWER_LOOKUP = new Map(ICON_NAMES.map((n) => [n.toLowerCase(), n]));

const isEmoji = (v: string) => v.trim().length > 0 && v.trim().length <= 8 && /\p{Extended_Pictographic}/u.test(v.trim());

export const resolveIconName = (input: string): string | null => {
  const t = input.trim();
  if (!t) return null;
  if (isEmoji(t)) return t;
  if (t in ICON_MAP) return t;
  const pascal = t.split(/[-_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  return pascal in ICON_MAP ? pascal : LOWER_LOOKUP.get(t.toLowerCase()) || null;
};

const Icon: React.FC<{ name: string; size?: number; className?: string }> = React.memo(
  ({ name, size = 20, className }) => {
    if (name && isEmoji(name)) {
      return (
        <span
          className={`inline-flex items-center justify-center leading-none select-none ${className || ''}`}
          style={{ fontSize: Math.max(12, size - 2), width: size, height: size }}
          aria-hidden="true"
        >
          {name.trim()}
        </span>
      );
    }
    const resolved = resolveIconName(name || '');
    const Comp = (resolved && ICON_MAP[resolved]) || Link;
    return <Comp size={size} className={className} />;
  }
);
Icon.displayName = 'Icon';

export const IconSelector: React.FC<{ initialIcon?: string; onSelectIcon: (name: string) => void }> = ({
  initialIcon = 'Folder', onSelectIcon,
}) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(initialIcon || 'Folder');
  const [custom, setCustom] = useState('');
  const [valid, setValid] = useState(true);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ICON_NAMES.filter((n) => n.toLowerCase().includes(q)) : ICON_NAMES;
  }, [query]);

  const onCustomChange = (val: string) => {
    setCustom(val);
    if (!val.trim()) return setValid(true);
    const resolved = resolveIconName(val);
    setValid(Boolean(resolved));
    if (resolved) setSelected(resolved);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-200/70 dark:border-white/[0.08] grid sm:grid-cols-2 gap-2.5">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input type="text" placeholder="搜索内置图标..." value={query} onChange={(e) => setQuery(e.target.value)} className="field-input pl-9" autoFocus />
        </div>
        <div className="relative">
          <input
            type="text"
            placeholder="输入图标名或 Emoji (如 🚀)..."
            value={custom}
            onChange={(e) => onCustomChange(e.target.value)}
            className={`field-input ${custom && !valid ? 'border-red-400 focus:border-red-500' : ''}`}
          />
          {custom && !valid && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-red-500">未找到</span>}
        </div>
      </div>

      <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-white/[0.02] border-b border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-slate-500 text-xs">已选</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-white/10 font-medium text-xs">
            <Icon name={selected} size={15} /> {selected}
          </span>
        </div>
        <button type="button" onClick={() => onSelectIcon(selected)} className="btn-primary px-3.5 py-1.5 text-xs">确定选择</button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 grid grid-cols-5 sm:grid-cols-8 gap-1.5">
        {filtered.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => { setSelected(n); setCustom(''); setValid(true); }}
            className={`p-2.5 rounded-xl flex flex-col items-center gap-1 transition-all ${
              selected === n
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 ring-1 ring-blue-500'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
            }`}
            title={n}
          >
            <Icon name={n} size={18} />
            <span className="text-[10px] truncate w-full text-center">{n}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default Icon;
