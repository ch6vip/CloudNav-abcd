import React from 'react';
import {
  AlertCircle,
  Archive,
  AtSign,
  Bell,
  Bike,
  Book,
  Bookmark,
  BookOpen,
  Bot,
  Briefcase,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Cloud,
  CloudRain,
  CloudSnow,
  Code,
  Columns,
  Compass,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Download,
  Edit,
  ExternalLink,
  File,
  FileText,
  Film,
  Filter,
  Flag,
  Flame,
  Folder,
  Gamepad2,
  Github,
  Gitlab,
  Globe,
  GraduationCap,
  Grid,
  Hash,
  Headphones,
  Heart,
  Hexagon,
  Highlighter,
  Home,
  Image,
  Info,
  Layers,
  Layout,
  LayoutGrid,
  Link,
  List,
  Lock,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  MessageSquare,
  Mic,
  Minus,
  Moon,
  MoreVertical,
  Music,
  Newspaper,
  Package,
  Palette,
  Pause,
  PenTool,
  Percent,
  Phone,
  Plane,
  Play,
  Plus,
  Rocket,
  Search,
  Send,
  Server,
  Settings,
  Share,
  Shield,
  Ship,
  ShoppingCart,
  Sidebar,
  Sparkles,
  Square,
  Star,
  Store,
  Sun,
  Tag,
  Target,
  Terminal,
  Thermometer,
  Train,
  Trash2,
  Triangle,
  Truck,
  Tv,
  Type,
  Upload,
  User,
  Users,
  Video,
  Volume2,
  Wifi,
  Wind,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export const ICON_MAP: Record<string, LucideIcon> = {
  Star,
  Heart,
  Bookmark,
  Flag,
  Tag,
  Hash,
  Home,
  User,
  Users,
  Settings,
  Bell,
  Mail,
  Calendar,
  Clock,
  MapPin,
  Phone,
  Camera,
  Image,
  Folder,
  File,
  Archive,
  Trash2,
  Download,
  Upload,
  Search,
  Filter,
  Menu,
  MoreVertical,
  ChevronDown,
  ChevronUp,
  Plus,
  Minus,
  X,
  Check,
  AlertCircle,
  Info,
  Edit,
  Copy,
  Share,
  Link,
  ExternalLink,
  Lock,
  Shield,
  Code,
  Terminal,
  Database,
  Server,
  Cloud,
  Wifi,
  Cpu,
  Wrench,
  Bot,
  Sparkles,
  Globe,
  Compass,
  Newspaper,
  Gamepad2,
  Palette,
  ShoppingCart,
  CreditCard,
  Package,
  Truck,
  Store,
  Briefcase,
  GraduationCap,
  Music,
  Play,
  Pause,
  Volume2,
  Headphones,
  Mic,
  Video,
  Film,
  Tv,
  Book,
  BookOpen,
  FileText,
  PenTool,
  Highlighter,
  Type,
  Layout,
  LayoutGrid,
  Grid,
  List,
  Columns,
  Sidebar,
  Layers,
  Circle,
  Square,
  Triangle,
  Hexagon,
  Zap,
  Target,
  Flame,
  Rocket,
  Plane,
  Car,
  Bike,
  Ship,
  Train,
  Moon,
  Sun,
  CloudRain,
  CloudSnow,
  Wind,
  Thermometer,
  Github,
  Gitlab,
  MessageSquare,
  MessageCircle,
  Send,
  AtSign,
  Percent,
};

export const ICON_NAMES = Object.keys(ICON_MAP);

const LOWERCASE_ICON_LOOKUP = new Map<string, string>(
  ICON_NAMES.map((name) => [name.toLowerCase(), name])
);

const kebabToPascal = (raw: string): string =>
  raw
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

export const isEmojiIcon = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 8) return false;
  return /\p{Extended_Pictographic}/u.test(trimmed);
};

export const resolveIconName = (input: string): string | null => {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (isEmojiIcon(trimmed)) return trimmed;
  if (trimmed in ICON_MAP) return trimmed;
  const pascal = kebabToPascal(trimmed);
  if (pascal in ICON_MAP) return pascal;
  const lowerMatch = LOWERCASE_ICON_LOOKUP.get(trimmed.toLowerCase());
  if (lowerMatch) return lowerMatch;
  return null;
};

interface IconProps {
  name: string;
  size?: number;
  className?: string;
}

const Icon: React.FC<IconProps> = React.memo(({ name, size = 20, className }) => {
  if (name && isEmojiIcon(name)) {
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
  const IconComponent = (resolved && ICON_MAP[resolved]) || Link;
  return <IconComponent size={size} className={className} />;
});

Icon.displayName = 'Icon';

export default Icon;
