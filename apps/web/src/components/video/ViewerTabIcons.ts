import { AlignLeft, List, Sparkles, MessageCircle } from 'lucide-react';
import type { PanelTab } from '../../lib/video/viewer-tabs';

export const PANEL_TAB_ICONS: Record<PanelTab, typeof List> = { videos: List, assistant: Sparkles, overview: AlignLeft, qa: MessageCircle, details: AlignLeft };
