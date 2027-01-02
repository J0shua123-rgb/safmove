import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Bell, X, Settings, Check, CheckCheck, Copy, Shield, Car, Megaphone, Sparkles, KeyRound } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type NotificationRole = 'passenger' | 'driver' | 'admin' | 'all';
export type NotificationCategory = 'trip' | 'pin' | 'admin' | 'safety' | 'system';

export interface AppNotification {
  id: string;
  recipient_id: string;
  recipient_role: NotificationRole;
  category: NotificationCategory;
  title: string;
  body: string;
  trip_id?: string | null;
  metadata?: { start_pin?: string; [key: string]: any } | null;
  is_read: boolean;
  created_at: string;
}

export function useNotifications(recipientId: string | null | undefined, role: 'passenger' | 'driver') {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authUid, setAuthUid] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (!cancelled && data?.user?.id) setAuthUid(data.user.id);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const matchIds = useMemo(() => {
    const ids = new Set<string>();
    if (recipientId) ids.add(String(recipientId));
    if (authUid) ids.add(String(authUid));
    return Array.from(ids);
  }, [recipientId, authUid]);

  const isRelevantRow = useCallback((row: AppNotification) => {
    if (row.recipient_role === 'all') return true;
    if (row.recipient_id === 'all' && row.recipient_role === role) return true;
    return matchIds.includes(String(row.recipient_id));
  }, [matchIds, role]);

  const dedupeById = (rows: AppNotification[]): AppNotification[] => {
    const seen = new Set<string>();
    const out: AppNotification[] = [];
    for (const r of rows) {
      if (!r?.id || seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(r);
    }
    return out;
  };

  const loadNotifications = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || matchIds.length === 0) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const idClauses = matchIds.map(id => `recipient_id.eq.${id}`).join(',');
      const { data, error: fetchErr } = await supabase
        .from('notifications')
        .select('*')
        .or(`${idClauses},recipient_id.eq.all,recipient_role.eq.all,and(recipient_role.eq.${role},recipient_id.eq.all)`)
        .order('created_at', { ascending: false })
        .range(0, 49);

      if (fetchErr) {
        // Table not yet created in Supabase SQL Editor — stay calm & empty
        if ((fetchErr.message || '').toLowerCase().includes('does not exist') || fetchErr.code === '42P01') {
          setItems([]);
          return;
        }
        throw fetchErr;
      }

      const filtered = dedupeById(((data ?? []) as AppNotification[]).filter(isRelevantRow));
      setItems(filtered);
    } catch (err: any) {
      setError(err?.message || 'Could not load notifications');
    } finally {
      setLoading(false);
    }
  }, [matchIds, role, isRelevantRow]);

  useEffect(() => {
    loadNotifications();
    if (!isSupabaseConfigured || !supabase || matchIds.length === 0) return;

    const channel = supabase
      .channel(`inbox_${role}_${matchIds[0]}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as AppNotification;
            if (isRelevantRow(row)) {
              setItems(prev => dedupeById([row, ...prev]));
            }
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as AppNotification;
            if (isRelevantRow(row)) {
              setItems(prev => dedupeById(prev.map(p => (p.id === row.id ? { ...p, ...row } : p))));
            }
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) setItems(prev => prev.filter(p => p.id !== oldRow.id));
          }
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [matchIds, role, loadNotifications, isRelevantRow]);

  const markAsRead = useCallback(async (id: string) => {
    setItems(prev => prev.map(n => (n.id === id ? { ...n, is_read: true } : n)));
    if (!isSupabaseConfigured || !supabase || matchIds.length === 0) return;
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .in('recipient_id', matchIds)
      .then(() => {});
  }, [matchIds]);

  const markAllRead = useCallback(async () => {
    const unreadIds = items.filter(n => !n.is_read && matchIds.includes(String(n.recipient_id))).map(n => n.id);
    setItems(prev => prev.map(n => ({ ...n, is_read: true })));
    if (!isSupabaseConfigured || !supabase || matchIds.length === 0 || unreadIds.length === 0) return;
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('id', unreadIds)
      .in('recipient_id', matchIds)
      .then(() => {});
  }, [items, matchIds]);

  const unreadCount = useMemo(() => items.filter(n => !n.is_read).length, [items]);

  return { items, unreadCount, loading, error, markAsRead, markAllRead, refresh: loadNotifications };
}

function timeAgo(iso: string): string {
  try {
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  } catch {
    return '';
  }
}

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  items: AppNotification[];
  loading: boolean;
  error: string | null;
  unreadCount: number;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onRefresh: () => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  onClose,
  onOpenSettings,
  items,
  loading,
  error,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread' | 'trips' | 'admin'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Always fetch latest persisted notifications whenever the drawer opens
  useEffect(() => {
    if (open) onRefresh();
  }, [open, onRefresh]);

  if (!open) return null;

  const filtered = items.filter(n => {
    if (filter === 'unread') return !n.is_read;
    if (filter === 'trips') return n.category === 'trip' || n.category === 'pin';
    if (filter === 'admin') return n.category === 'admin' || n.category === 'safety' || n.category === 'system';
    return true;
  });

  const handleCopyPin = (id: string, pin: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(pin).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const categoryIcon = (cat: NotificationCategory) => {
    switch (cat) {
      case 'pin': return <KeyRound className="w-4 h-4 text-yellow-400" />;
      case 'trip': return <Car className="w-4 h-4 text-emerald-400" />;
      case 'admin': return <Megaphone className="w-4 h-4 text-sky-400" />;
      case 'safety': return <Shield className="w-4 h-4 text-rose-400" />;
      default: return <Sparkles className="w-4 h-4 text-amber-300" />;
    }
  };

  const drawerNode = (
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-stretch sm:justify-end bg-black/75 backdrop-blur-sm"
      style={{ isolation: 'isolate' }}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[84dvh] sm:h-full rounded-t-3xl sm:rounded-none sm:rounded-l-3xl flex flex-col overflow-hidden border-t sm:border-t-0 sm:border-l border-white/10 shadow-2xl"
        style={{ background: '#0B0F1A' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-yellow-400/15 border border-yellow-400/30 flex items-center justify-center">
              <Bell className="w-4 h-4 text-yellow-400" />
            </div>
            <div>
              <h2 className="text-base font-black text-white leading-tight">Notifications &amp; Messages</h2>
              <p className="text-[11px] text-white/45 font-medium">
                {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount === 1 ? '' : 's'}` : 'All caught up'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => { onClose(); onOpenSettings(); }}
              title="Notification Settings"
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 text-white/70 hover:text-yellow-400 transition cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs + Mark all read */}
        <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {([
              { id: 'all', label: 'All' },
              { id: 'unread', label: `Unread${unreadCount ? ` (${unreadCount})` : ''}` },
              { id: 'trips', label: 'Trips' },
              { id: 'admin', label: 'Admin' },
            ] as const).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold transition shrink-0 cursor-pointer"
                style={
                  filter === tab.id
                    ? { background: '#FACC15', color: '#111827' }
                    : { background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.65)' }
                }
              >
                {tab.label}
              </button>
            ))}
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="flex items-center gap-1 text-[11px] font-bold text-yellow-400 hover:underline shrink-0 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          )}
        </div>

        {/* Inbox List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {error && (
            <div className="rounded-2xl p-3 bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={onRefresh} className="font-bold underline cursor-pointer">Retry</button>
            </div>
          )}

          {loading && items.length === 0 ? (
            <div className="py-12 text-center text-xs text-white/40 font-semibold">Loading inbox…</div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto">
                <Bell className="w-5 h-5 text-white/25" />
              </div>
              <p className="text-sm font-bold text-white/70">No messages yet</p>
              <p className="text-xs text-white/40 max-w-[220px] mx-auto">
                Trip updates, pickup PINs, and messages from SafMove Admin will appear here in real time.
              </p>
            </div>
          ) : (
            filtered.map(item => {
              const pin = item.metadata?.start_pin ? String(item.metadata.start_pin).replace(/^#/, '') : null;
              const isPinCard = item.category === 'pin' && pin;

              return (
                <div
                  key={item.id}
                  onClick={() => { if (!item.is_read) onMarkRead(item.id); }}
                  className="rounded-2xl p-3.5 border transition cursor-pointer"
                  style={
                    isPinCard
                      ? {
                          background: 'linear-gradient(135deg, rgba(250,204,21,0.16) 0%, rgba(16,185,129,0.10) 100%)',
                          borderColor: item.is_read ? 'rgba(250,204,21,0.28)' : 'rgba(250,204,21,0.65)',
                        }
                      : {
                          background: item.is_read ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)',
                          borderColor: item.is_read ? 'rgba(255,255,255,0.07)' : 'rgba(250,204,21,0.30)',
                        }
                  }
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-black/30 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                      {categoryIcon(item.category)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-extrabold text-white truncate">{item.title}</p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!item.is_read && <span className="w-2 h-2 rounded-full bg-yellow-400" />}
                          <span className="text-[10px] text-white/40 font-medium">{timeAgo(item.created_at)}</span>
                        </div>
                      </div>
                      <p className="text-xs text-white/65 mt-1 leading-relaxed">{item.body}</p>

                      {isPinCard && pin && (
                        <div className="mt-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/40 border border-yellow-400/40">
                          <div>
                            <p className="text-[9px] font-black uppercase tracking-wider text-yellow-400/80">
                              Pickup PIN
                            </p>
                            <p className="text-xl font-black tracking-[0.28em] text-yellow-400 leading-tight">
                              {pin}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleCopyPin(item.id, pin, e)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-yellow-400 text-slate-950 active:scale-95 transition cursor-pointer"
                          >
                            {copiedId === item.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedId === item.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(drawerNode, document.body) : drawerNode;
};
