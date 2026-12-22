'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Database,
  Factory,
  Filter,
  Layers,
  Menu,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Wrench,
  X,
} from 'lucide-react';
import type { DatabaseState, ProductionOrder, Stage } from '@/lib/types';

type DashboardPayload = DatabaseState & { supabaseEnabled: boolean };

const STAGE_LABELS: Record<Stage, string> = {
  STARTING: '1. Starting',
  HALF_FINISHED: '2. Half Done',
  FINISHED: '3. Finished',
};

type SmartCategory =
  | 'ALL'
  | 'Refrigerators & Chillers'
  | 'Tables & Counters'
  | 'Racks & Shelves'
  | 'Cooking & Kitchen'
  | 'Other Fabricated';

const SMART_CATEGORIES: Exclude<SmartCategory, 'ALL'>[] = [
  'Refrigerators & Chillers',
  'Tables & Counters',
  'Racks & Shelves',
  'Cooking & Kitchen',
  'Other Fabricated',
];

function classifyProduct(name: string): Exclude<SmartCategory, 'ALL'> {
  const n = name.toLowerCase();
  if (
    /refrig|chiller|freezer|freeze|visicooler|display.*cool|cool.*counter|undercounter|cold/.test(n) &&
    !/fryer/.test(n)
  ) {
    return 'Refrigerators & Chillers';
  }
  if (/rack|shelf|shelves|dunage/.test(n)) return 'Racks & Shelves';
  if (/table|bain|counter|worktop|cabinet/.test(n)) return 'Tables & Counters';
  if (/fryer|tandoor|range|oven|griddle|hood|sink|burner|exhaust|bbq|bar b que/.test(n)) {
    return 'Cooking & Kitchen';
  }
  return 'Other Fabricated';
}

export default function TapanErpApp() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'production' | 'inventory' | 'bom' | 'sync'>('production');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // New Production Modal
  const [showNewOrderModal, setShowNewOrderModal] = useState(false);
  const [prodCategoryFilter, setProdCategoryFilter] = useState<SmartCategory>('ALL');
  const [newProductId, setNewProductId] = useState('prod-dcc-48');
  const [newQty, setNewQty] = useState(1);
  const [newAssignedTo, setNewAssignedTo] = useState('Ramesh (Workshop)');
  const [newNotes, setNewNotes] = useState('');
  const [showCompletedOrders, setShowCompletedOrders] = useState(false);

  // Stage qty overrides
  const [overrides, setOverrides] = useState<Record<string, { actual_qty: string; variance_reason: string }>>({});

  // Inventory filters & slide-over drawer
  const [invSearch, setInvSearch] = useState('');
  const [invFilter, setInvFilter] = useState<'ALL' | 'RAW_MATERIAL' | 'FINISHED_GOOD'>('ALL');
  const [invGroupFilter, setInvGroupFilter] = useState<string>('ALL');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedTraceItemId, setSelectedTraceItemId] = useState<string | null>(null);

  // Stock adjustment modal
  const [adjustItemId, setAdjustItemId] = useState<string | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<string>('50');
  const [adjustGodown, setAdjustGodown] = useState<'Raw Material' | 'Half Finished' | 'Completed Product'>('Raw Material');

  // BOM editor
  const [bomCategoryFilter, setBomCategoryFilter] = useState<SmartCategory>('ALL');
  const [bomProductId, setBomProductId] = useState('prod-dcc-48');
  const [bomStage, setBomStage] = useState<Stage>('STARTING');
  const [bomStockItemId, setBomStockItemId] = useState<string>('');
  const [bomQty, setBomQty] = useState<string>('1');
  const [bomNotes, setBomNotes] = useState<string>('');
  const [selectedProductBoms, setSelectedProductBoms] = useState<DashboardPayload['bom_items']>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Day Book & Ledgers
  const [syncSubTab, setSyncSubTab] = useState<'daybook' | 'ledgers'>('daybook');
  const [vchTypeFilter, setVchTypeFilter] = useState<string>('ALL');
  const [vchSearch, setVchSearch] = useState<string>('');
  const [expandedVoucherId, setExpandedVoucherId] = useState<string | null>(null);
  const [ledgerSearch, setLedgerSearch] = useState<string>('');

  const notify = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as DashboardPayload;
      setData(json);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
    const timer = setInterval(fetchDashboard, 15000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  const fetchSelectedBom = useCallback(async (productId: string) => {
    if (!productId) return;
    try {
      const res = await fetch(`/api/bom?product_id=${encodeURIComponent(productId)}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setSelectedProductBoms(json.bom_items || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (tab === 'bom' && bomProductId) {
      fetchSelectedBom(bomProductId);
    }
  }, [tab, bomProductId, fetchSelectedBom]);

  const stockMap = useMemo(() => {
    const m = new Map<string, DashboardPayload['stock_items'][number]>();
    data?.stock_items.forEach((s) => m.set(s.id, s));
    return m;
  }, [data]);

  const productMap = useMemo(() => {
    const m = new Map<string, DashboardPayload['products'][number]>();
    data?.products.forEach((p) => m.set(p.id, p));
    return m;
  }, [data]);

  const catalogOptions = useMemo(() => {
    if (!data) return [];
    const bomProductIds = new Set(data.bom_items.map((b) => b.product_id));
    const byStockId = new Map<string, { id: string; name: string; category: Exclude<SmartCategory, 'ALL'>; hasBom: boolean }>();

    data.products.forEach((p) => {
      const key = p.finished_stock_item_id || p.id;
      byStockId.set(key, {
        id: p.id,
        name: p.name,
        category: classifyProduct(p.name),
        hasBom: bomProductIds.has(p.id),
      });
    });

    data.stock_items
      .filter((s) => s.item_type === 'FINISHED_GOOD')
      .forEach((s) => {
        if (!byStockId.has(s.id)) {
          byStockId.set(s.id, {
            id: s.id,
            name: s.name,
            category: classifyProduct(s.name),
            hasBom: false,
          });
        }
      });

    return Array.from(byStockId.values()).sort((a, b) => {
      if (a.hasBom !== b.hasBom) return a.hasBom ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [data]);

  const stats = useMemo(() => {
    if (!data) {
      return { active: 0, completed: 0, variances: 0, pendingSync: 0, failedSync: 0, rawStockCount: 0, halfUnits: 0, completedUnits: 0 };
    }
    const active = data.production_orders.filter((o) => o.status === 'IN_PROGRESS').length;
    const completed = data.production_orders.filter((o) => o.status === 'COMPLETED').length;
    const variances = data.production_consumptions.filter((c) => c.stage_completed && c.variance !== 0).length;
    const pendingSync = data.sync_queue.filter((j) => j.status === 'PENDING').length;
    const failedSync = data.sync_queue.filter((j) => j.status === 'FAILED').length;
    const rawStockCount = data.stock_items.filter((s) => s.category === 'Raw Material').length;
    const halfUnits = data.stock_items.reduce((acc, s) => acc + Math.max(0, s.half_finished_stock), 0);
    const completedUnits = data.stock_items.reduce((acc, s) => acc + Math.max(0, s.completed_stock), 0);
    return { active, completed, variances, pendingSync, failedSync, rawStockCount, halfUnits, completedUnits };
  }, [data]);

  async function handleStartProduction(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction('start');
    try {
      const res = await fetch('/api/production/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: newProductId,
          quantity: Number(newQty),
          assigned_to: newAssignedTo,
          notes: newNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setNewNotes('');
      setShowNewOrderModal(false);
      await fetchDashboard();
      notify('ok', `Started ${json.order.order_number} with 3-stage BOM`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error starting order');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCompleteStage(order: ProductionOrder) {
    if (order.current_stage === 'COMPLETED') return;
    setBusyAction(`stage-${order.id}`);
    try {
      const stageItems = (data?.production_consumptions || []).filter(
        (c) => c.production_order_id === order.id && c.stage === order.current_stage
      );

      const itemsPayload = stageItems.map((c) => {
        const ov = overrides[c.id];
        return {
          id: c.id,
          actual_qty: ov ? Number(ov.actual_qty) : c.actual_qty,
          variance_reason: ov?.variance_reason || c.variance_reason || undefined,
        };
      });

      const res = await fetch(`/api/production/orders/${order.id}/complete-stage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: itemsPayload, expected_stage: order.current_stage }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      await fetchDashboard();
      notify('ok', `Stage completed! Stock Journal ${json.voucher.voucher_number} synced to Tally.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to complete stage');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAdjustStock(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustItemId) return;
    setBusyAction('adjust');
    try {
      const res = await fetch('/api/inventory/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stock_item_id: adjustItemId,
          delta_qty: Number(adjustDelta),
          godown: adjustGodown,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setAdjustItemId(null);
      await fetchDashboard();
      notify('ok', 'Stock updated & Stock Journal queued for Tally.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Adjustment failed');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddBomItem(e: React.FormEvent) {
    e.preventDefault();
    const targetItemId =
      bomStockItemId || data?.stock_items.find((s) => s.item_type === 'RAW_MATERIAL')?.id;
    if (!targetItemId) return;
    setBusyAction('bom');
    try {
      const res = await fetch('/api/bom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: bomProductId,
          stage: bomStage,
          stock_item_id: targetItemId,
          standard_qty: Number(bomQty),
          notes: bomNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setBomNotes('');
      await fetchSelectedBom(bomProductId);
      notify('ok', 'Recipe line saved!');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to save BOM');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSyncAction(payload: Record<string, unknown>, label: string) {
    setBusyAction(label);
    try {
      const res = await fetch('/api/sync/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      await fetchDashboard();
      notify('ok', label);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResetDemo() {
    setBusyAction('reset');
    try {
      await fetch('/api/demo/reset', { method: 'POST' });
      setOverrides({});
      await fetchDashboard();
      notify('ok', 'Demo state reset.');
    } catch {
      notify('err', 'Failed to reset demo data');
    } finally {
      setBusyAction(null);
    }
  }

  if (loading || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div className="flex items-center gap-3">
            <RefreshCw className="h-5 w-5 animate-spin text-blue-600" />
            <span className="text-sm font-medium">Connecting to Tapan Refrigeration ERP...</span>
          </div>
          {loadError && (
            <button
              onClick={fetchDashboard}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Retry ({loadError})
            </button>
          )}
        </div>
      </div>
    );
  }

  const agentSeenRecently =
    data.sync_state.agent_last_seen_at &&
    Date.now() - new Date(data.sync_state.agent_last_seen_at).getTime() < 90000;

  const activeOrders = data.production_orders.filter((o) => o.status === 'IN_PROGRESS');
  const completedOrders = data.production_orders.filter((o) => o.status === 'COMPLETED');

  const filteredInventory = data.stock_items
    .filter((s) => (invFilter === 'ALL' ? true : s.item_type === invFilter))
    .filter((s) => (invGroupFilter === 'ALL' ? true : s.category === invGroupFilter))
    .filter((s) =>
      inStockOnly
        ? s.raw_material_stock !== 0 || s.half_finished_stock !== 0 || s.completed_stock !== 0
        : true
    )
    .filter((s) => s.name.toLowerCase().includes(invSearch.toLowerCase()));

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed right-6 bottom-6 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-xl ${
            toast.type === 'ok' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {toast.type === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          {toast.text}
        </div>
      )}

      {/* Clean Left Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-slate-950 text-slate-100 lg:flex">
        <div>
          <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow">
              <Factory className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-white">Tapan Refrigeration</div>
              <div className="text-[11px] text-slate-400">TSM Industries LLP</div>
            </div>
          </div>

          <nav className="space-y-1 p-3">
            {[
              { id: 'production', label: 'Production Floor', icon: Factory, badge: stats.active },
              { id: 'inventory', label: '3-Godown Inventory', icon: Layers, badge: data.stock_items.length },
              { id: 'bom', label: 'Product Recipes (BOM)', icon: ClipboardList, badge: data.products.length },
              { id: 'sync', label: 'Tally Day Book & Sync', icon: ArrowRightLeft, badge: stats.pendingSync + stats.failedSync || null },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.badge !== null && item.badge > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        active ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer: Connection & Settings */}
        <div className="space-y-2.5 border-t border-slate-800 p-4 text-xs">
          <div
            className={`flex items-center gap-2 rounded-lg px-3 py-2 font-medium ${
              agentSeenRecently && data.sync_state.tally_online
                ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/60'
                : 'bg-slate-900 text-slate-400 border border-slate-800'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                agentSeenRecently && data.sync_state.tally_online
                  ? 'animate-pulse bg-emerald-400'
                  : 'bg-slate-500'
              }`}
            />
            {agentSeenRecently && data.sync_state.tally_online
              ? 'TallyPrime Online (9000)'
              : 'Tally Offline (Queued)'}
          </div>

          <div className="flex items-center justify-between text-slate-400 px-1">
            <span className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5" />
              {data.supabaseEnabled ? 'Supabase Live' : 'Local Demo'}
            </span>
            <button
              onClick={() =>
                handleSyncAction(
                  {
                    action: 'TOGGLE_EDUCATIONAL_MODE',
                    educational_mode: !data.sync_state.educational_mode,
                    educational_date: '2026-04-01',
                  },
                  data.sync_state.educational_mode ? 'Switched to Live Date' : 'Switched to Edu Date (2026-04-01)'
                )
              }
              className="text-indigo-400 hover:underline"
              title="Toggle Trial/Edu Tally Date"
            >
              {data.sync_state.educational_mode ? 'Edu: 01-Apr' : 'Live Date'}
            </button>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              onClick={() =>
                handleSyncAction({ action: 'PUSH_MASTERS_TO_TALLY' }, 'Masters queued for Tally')
              }
              className="flex-1 rounded-lg bg-slate-800 py-1.5 text-center font-medium text-slate-200 hover:bg-slate-700"
            >
              Push Masters
            </button>
            <button
              onClick={handleResetDemo}
              className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-300 hover:bg-slate-700"
              title="Reset Demo Data"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 overflow-x-hidden">
        {/* Mobile Header */}
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Factory className="h-5 w-5 text-blue-600" />
              <span className="text-sm">Tapan Refrigeration</span>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              agentSeenRecently && data.sync_state.tally_online
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                agentSeenRecently && data.sync_state.tally_online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
              }`}
            />
            {agentSeenRecently && data.sync_state.tally_online ? 'Tally Online' : 'Offline'}
          </span>
        </header>

        {/* Mobile Slide-Out Sidebar Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-slate-950/50 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <aside
              className="flex h-full w-72 flex-col justify-between bg-slate-950 text-slate-100 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
                      <Factory className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">Tapan Refrigeration</div>
                      <div className="text-[11px] text-slate-400">TSM Industries LLP</div>
                    </div>
                  </div>
                  <button
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <nav className="space-y-1 p-3">
                  {[
                    { id: 'production', label: 'Production Floor', icon: Factory, badge: stats.active },
                    { id: 'inventory', label: '3-Godown Inventory', icon: Layers, badge: data.stock_items.length },
                    { id: 'bom', label: 'Product Recipes (BOM)', icon: ClipboardList, badge: data.products.length },
                    { id: 'sync', label: 'Tally Day Book & Sync', icon: ArrowRightLeft, badge: stats.pendingSync + stats.failedSync || null },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setTab(item.id as typeof tab);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4" />
                          {item.label}
                        </span>
                        {item.badge !== null && item.badge > 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              active ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="space-y-2.5 border-t border-slate-800 p-4 text-xs">
                <div
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 font-medium ${
                    agentSeenRecently && data.sync_state.tally_online
                      ? 'border border-emerald-800/60 bg-emerald-950/60 text-emerald-300'
                      : 'border border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      agentSeenRecently && data.sync_state.tally_online
                        ? 'animate-pulse bg-emerald-400'
                        : 'bg-slate-500'
                    }`}
                  />
                  {agentSeenRecently && data.sync_state.tally_online
                    ? 'TallyPrime Online (9000)'
                    : 'Tally Offline (Queued)'}
                </div>

                <div className="flex items-center justify-between px-1 text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Database className="h-3.5 w-3.5" />
                    {data.supabaseEnabled ? 'Supabase Live' : 'Local Demo'}
                  </span>
                  <button
                    onClick={() =>
                      handleSyncAction(
                        {
                          action: 'TOGGLE_EDUCATIONAL_MODE',
                          educational_mode: !data.sync_state.educational_mode,
                          educational_date: '2026-04-01',
                        },
                        data.sync_state.educational_mode ? 'Switched to Live Date' : 'Switched to Edu Date (2026-04-01)'
                      )
                    }
                    className="text-indigo-400 hover:underline"
                  >
                    {data.sync_state.educational_mode ? 'Edu: 01-Apr' : 'Live Date'}
                  </button>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => {
                      handleSyncAction({ action: 'PUSH_MASTERS_TO_TALLY' }, 'Masters queued for Tally');
                      setMobileMenuOpen(false);
                    }}
                    className="flex-1 rounded-lg bg-slate-800 py-2 text-center font-medium text-slate-200 hover:bg-slate-700"
                  >
                    Push Masters
                  </button>
                  <button
                    onClick={() => {
                      handleResetDemo();
                      setMobileMenuOpen(false);
                    }}
                    className="rounded-lg bg-slate-800 px-3 py-2 text-slate-300 hover:bg-slate-700"
                    title="Reset Demo Data"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}

        <main className="mx-auto max-w-6xl px-5 py-7 sm:px-8">
          {/* TAB 1: PRODUCTION FLOOR */}
          {tab === 'production' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">Production Floor</h1>
                  <p className="text-sm text-slate-500">
                    3-stage manufacturing synced automatically to TallyPrime Stock Journals
                  </p>
                </div>
                <button
                  onClick={() => setShowNewOrderModal(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  New Production Order
                </button>
              </div>

              {/* Clean 4-Card KPI Strip */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <StatCard label="Active in Workshop" value={stats.active} sub="Orders in progress" accent="blue" />
                <StatCard label="Completed Orders" value={stats.completed} sub="Moved to Completed Godown" accent="emerald" />
                <StatCard label="Material Variances" value={stats.variances} sub="Extra / Less vs BOM" accent="rose" />
                <StatCard
                  label="Tally Sync Queue"
                  value={stats.pendingSync}
                  sub={stats.pendingSync === 0 ? 'All journals synced' : 'Waiting for Tally'}
                  accent="slate"
                />
              </div>

              {/* Active Orders */}
              <div className="space-y-4">
                {activeOrders.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                    <Factory className="mx-auto h-8 w-8 text-slate-300" />
                    <p className="mt-2 text-sm font-medium text-slate-700">No active orders on the floor</p>
                    <p className="text-xs text-slate-400">Click &quot;New Production Order&quot; to start building a unit.</p>
                  </div>
                )}

                {activeOrders.map((order) => {
                  const product = productMap.get(order.product_id);
                  const orderConsumptions = data.production_consumptions.filter(
                    (c) => c.production_order_id === order.id
                  );
                  const stageItems = orderConsumptions.filter((c) => c.stage === order.current_stage);

                  return (
                    <div
                      key={order.id}
                      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
                        <div className="flex items-center gap-3">
                          <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-white">
                            {order.order_number}
                          </span>
                          <div>
                            <h3 className="text-base font-bold text-slate-900">
                              {product?.name || order.product_id}{' '}
                              <span className="font-normal text-slate-500">× {order.quantity}</span>
                            </h3>
                            <p className="text-xs text-slate-500">
                              {order.assigned_to || 'Workshop'} • {order.voucher_date}
                              {order.notes ? ` • ${order.notes}` : ''}
                            </p>
                          </div>
                        </div>

                        {/* Visual 3-Stage Stepper */}
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          {(['STARTING', 'HALF_FINISHED', 'FINISHED'] as Stage[]).map((st, idx) => {
                            const rank = { STARTING: 0, HALF_FINISHED: 1, FINISHED: 2, COMPLETED: 3 };
                            const curr = rank[order.current_stage];
                            const done = curr > idx;
                            const active = curr === idx;
                            return (
                              <React.Fragment key={st}>
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 ${
                                    done
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : active
                                      ? 'bg-blue-600 text-white shadow-sm'
                                      : 'bg-slate-100 text-slate-400'
                                  }`}
                                >
                                  {done && <CheckCircle2 className="h-3.5 w-3.5" />}
                                  {STAGE_LABELS[st]}
                                </span>
                                {idx < 2 && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
                              </React.Fragment>
                            );
                          })}
                        </div>
                      </div>

                      <div className="p-6">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-800">
                              {STAGE_LABELS[order.current_stage as Stage]} — Required Materials
                            </h4>
                            <p className="text-xs text-slate-500">
                              Adjust Actual Qty if worker used more or less than standard BOM
                            </p>
                          </div>
                          <button
                            onClick={() => handleCompleteStage(order)}
                            disabled={busyAction === `stage-${order.id}`}
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {busyAction === `stage-${order.id}`
                              ? 'Syncing to Tally...'
                              : order.current_stage === 'FINISHED'
                              ? 'Finish & Move to Completed Godown'
                              : 'Complete Stage & Sync to Tally'}
                          </button>
                        </div>

                        {stageItems.length === 0 ? (
                          <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
                            No raw materials configured for this stage. You can still complete this stage or add materials in <strong>Product Recipes (BOM)</strong>.
                          </div>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full text-left text-sm">
                              <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                                <tr>
                                  <th className="px-4 py-2.5">Material</th>
                                  <th className="px-3 py-2.5">Raw Stock</th>
                                  <th className="px-3 py-2.5">Standard</th>
                                  <th className="px-3 py-2.5">Actual Used</th>
                                  <th className="px-3 py-2.5">Variance</th>
                                  <th className="px-4 py-2.5">Reason</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {stageItems.map((c) => {
                                  const item = stockMap.get(c.stock_item_id);
                                  const ov = overrides[c.id];
                                  const actualVal = ov ? Number(ov.actual_qty) : c.actual_qty;
                                  const variance = Number((actualVal - c.standard_qty).toFixed(3));
                                  return (
                                    <tr key={c.id} className="hover:bg-slate-50/50">
                                      <td className="px-4 py-2.5 font-medium text-slate-900">
                                        {item?.name || c.stock_item_id}
                                      </td>
                                      <td className="px-3 py-2.5 font-mono text-xs text-slate-500">
                                        {item ? `${item.raw_material_stock} ${item.unit}` : '-'}
                                      </td>
                                      <td className="px-3 py-2.5 font-mono text-slate-700">
                                        {c.standard_qty} {item?.unit}
                                      </td>
                                      <td className="px-3 py-2.5">
                                        <input
                                          type="number"
                                          step="0.1"
                                          min="0"
                                          value={ov ? ov.actual_qty : String(c.actual_qty)}
                                          onChange={(e) =>
                                            setOverrides((prev) => ({
                                              ...prev,
                                              [c.id]: {
                                                actual_qty: e.target.value,
                                                variance_reason: prev[c.id]?.variance_reason || '',
                                              },
                                            }))
                                          }
                                          className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 font-mono text-sm focus:border-blue-500 focus:outline-none"
                                        />
                                      </td>
                                      <td className="px-3 py-2.5">
                                        <VarianceBadge variance={variance} unit={item?.unit || ''} />
                                      </td>
                                      <td className="px-4 py-2.5">
                                        <input
                                          type="text"
                                          placeholder={variance !== 0 ? 'Why extra/less?' : 'Optional'}
                                          value={ov?.variance_reason || ''}
                                          onChange={(e) =>
                                            setOverrides((prev) => ({
                                              ...prev,
                                              [c.id]: {
                                                actual_qty: prev[c.id]?.actual_qty ?? String(c.actual_qty),
                                                variance_reason: e.target.value,
                                              },
                                            }))
                                          }
                                          className="w-full min-w-[150px] rounded-lg border border-slate-200 px-2.5 py-1 text-xs focus:border-blue-500 focus:outline-none"
                                        />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Collapsible Completed History */}
              {completedOrders.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white">
                  <button
                    onClick={() => setShowCompletedOrders(!showCompletedOrders)}
                    className="flex w-full items-center justify-between px-6 py-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2">
                      <PackageCheck className="h-4 w-4 text-emerald-600" />
                      Completed Production History ({completedOrders.length})
                    </span>
                    <ChevronDown className={`h-4 w-4 transition ${showCompletedOrders ? 'rotate-180' : ''}`} />
                  </button>
                  {showCompletedOrders && (
                    <div className="divide-y divide-slate-100 border-t border-slate-100 px-6 py-2">
                      {completedOrders.map((o) => {
                        const prod = productMap.get(o.product_id);
                        return (
                          <div key={o.id} className="flex items-center justify-between py-3 text-xs">
                            <div>
                              <span className="font-mono font-bold text-slate-800">{o.order_number}</span>{' '}
                              <span className="font-semibold text-slate-900">{prod?.name}</span> × {o.quantity}
                            </div>
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700">
                              Moved to Completed Product
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: 3-GODOWN INVENTORY */}
          {tab === 'inventory' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">3-Godown Inventory</h1>
                <p className="text-sm text-slate-500">
                  Live stock across Raw Material, Half Finished, and Completed Product godowns. Click any item to view where it is used.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="1. Raw Material Godown" value={stats.rawStockCount} sub="Raw material SKUs tracked" accent="blue" />
                <StatCard label="2. Half Finished Godown" value={stats.halfUnits} sub="Units currently on floor" accent="amber" />
                <StatCard label="3. Completed Product Godown" value={stats.completedUnits} sub="Total finished units in Tally" accent="emerald" />
              </div>

              {/* Search & Filter Bar */}
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder={`Search ${data.stock_items.length} Tally items...`}
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <select
                  value={invGroupFilter}
                  onChange={(e) => setInvGroupFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <option value="ALL">All Groups ({data.stock_items.length})</option>
                  {Array.from(new Set(data.stock_items.map((s) => s.category))).sort().map((grp) => (
                    <option key={grp} value={grp}>
                      {grp} ({data.stock_items.filter((s) => s.category === grp).length})
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setInStockOnly(!inStockOnly)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    inStockOnly
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  Non-Zero Stock Only
                </button>
                <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
                  {[
                    { id: 'ALL', label: 'All' },
                    { id: 'RAW_MATERIAL', label: 'Raw' },
                    { id: 'FINISHED_GOOD', label: 'Finished' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setInvFilter(f.id as typeof invFilter)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                        invFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Item Name</th>
                      <th className="px-3 py-3">Stock Group</th>
                      <th className="px-3 py-3">Unit</th>
                      <th className="px-3 py-3 text-right">Raw Material</th>
                      <th className="px-3 py-3 text-right">Half Finished</th>
                      <th className="px-3 py-3 text-right">Completed / Tally</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInventory.slice(0, 200).map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedTraceItemId(item.id)}
                        className="cursor-pointer transition hover:bg-blue-50/40"
                      >
                        <td className="px-5 py-3 font-medium text-slate-900">{item.name}</td>
                        <td className="px-3 py-3 text-xs text-slate-500">{item.category}</td>
                        <td className="px-3 py-3 text-xs text-slate-600">{item.unit}</td>
                        <td className="px-3 py-3 text-right font-mono text-slate-800">{item.raw_material_stock}</td>
                        <td className="px-3 py-3 text-right font-mono text-amber-700">{item.half_finished_stock}</td>
                        <td className="px-3 py-3 text-right font-mono font-semibold text-emerald-700">{item.completed_stock}</td>
                        <td className="px-5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => {
                              setAdjustItemId(item.id);
                              setAdjustGodown(item.item_type === 'RAW_MATERIAL' ? 'Raw Material' : 'Completed Product');
                            }}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            +/- Adjust
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: PRODUCT RECIPES (3-STAGE BOM) */}
          {tab === 'bom' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">Product Recipes (3-Stage BOM)</h1>
                  <p className="text-sm text-slate-500">
                    Define raw materials once per model — they auto-load whenever production starts
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={bomCategoryFilter}
                    onChange={(e) => {
                      const cat = e.target.value as SmartCategory;
                      setBomCategoryFilter(cat);
                      const first = catalogOptions.find((c) => cat === 'ALL' || c.category === cat);
                      if (first) setBomProductId(first.id);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
                  >
                    <option value="ALL">All Categories ({catalogOptions.length})</option>
                    {SMART_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat} ({catalogOptions.filter((c) => c.category === cat).length})
                      </option>
                    ))}
                  </select>
                  <select
                    value={bomProductId}
                    onChange={(e) => setBomProductId(e.target.value)}
                    className="max-w-md rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
                  >
                    {catalogOptions
                      .filter((c) => bomCategoryFilter === 'ALL' || c.category === bomCategoryFilter)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.hasBom ? '✓ ' : ''}{p.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {(['STARTING', 'HALF_FINISHED', 'FINISHED'] as Stage[]).map((stage) => {
                  const items = selectedProductBoms.filter((b) => b.stage === stage);
                  return (
                    <div key={stage} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
                        <Wrench className="h-4 w-4 text-blue-600" />
                        {STAGE_LABELS[stage]}
                      </h3>
                      <div className="space-y-2">
                        {items.map((b) => {
                          const s = stockMap.get(b.stock_item_id);
                          return (
                            <div
                              key={b.id}
                              className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                            >
                              <div>
                                <div className="font-semibold text-slate-900">{s?.name || b.stock_item_id}</div>
                                {b.notes && <div className="text-slate-500">{b.notes}</div>}
                              </div>
                              <span className="rounded-lg bg-blue-50 px-2 py-1 font-mono font-bold text-blue-700">
                                {b.standard_qty} {s?.unit}
                              </span>
                            </div>
                          );
                        })}
                        {items.length === 0 && (
                          <p className="py-4 text-center text-xs text-slate-400">No materials added yet</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={handleAddBomItem}
                className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-slate-500">Stage</label>
                  <select
                    value={bomStage}
                    onChange={(e) => setBomStage(e.target.value as Stage)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
                  >
                    <option value="STARTING">1. Starting</option>
                    <option value="HALF_FINISHED">2. Half Done</option>
                    <option value="FINISHED">3. Finished</option>
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-medium text-slate-500">Raw Material</label>
                  <select
                    value={bomStockItemId || data.stock_items.find((s) => s.item_type === 'RAW_MATERIAL')?.id || ''}
                    onChange={(e) => setBomStockItemId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
                  >
                    {data.stock_items
                      .filter((s) => s.item_type === 'RAW_MATERIAL')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.unit})
                        </option>
                      ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-500">Qty</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={bomQty}
                    onChange={(e) => setBomQty(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex items-end sm:col-span-3">
                  <button
                    type="submit"
                    disabled={busyAction === 'bom'}
                    className="w-full rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    + Add / Update Material
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 4: TALLY DAY BOOK & SYNC */}
          {tab === 'sync' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Tally Day Book & Sync</h1>
                <p className="text-sm text-slate-500">
                  Real-time sync queue and all {data.tally_vouchers.length} Tally vouchers. Click any row to see item details.
                </p>
              </div>

              {data.sync_queue.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-3 text-sm font-bold text-slate-900">Recent Sync Jobs (Web → Tally)</h2>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {data.sync_queue.slice(0, 6).map((job) => (
                      <div key={job.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                        <span className="font-mono font-semibold text-slate-700">{job.entity_type}</span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              job.status === 'DONE'
                                ? 'bg-emerald-100 text-emerald-700'
                                : job.status === 'FAILED'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {job.status}
                          </span>
                          {job.status === 'FAILED' && (
                            <button
                              onClick={() => handleSyncAction({ action: 'RETRY_JOB', jobId: job.id }, 'Job re-queued')}
                              className="rounded bg-slate-900 px-2 py-0.5 text-white"
                            >
                              Retry
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSyncSubTab('daybook')}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                        syncSubTab === 'daybook' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      Tally Day Book ({data.tally_vouchers.length})
                    </button>
                    <button
                      onClick={() => setSyncSubTab('ledgers')}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                        syncSubTab === 'ledgers' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      Ledgers ({data.ledgers?.length || 0})
                    </button>
                  </div>

                  {syncSubTab === 'daybook' ? (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        placeholder="Search party, voucher #, narration..."
                        value={vchSearch}
                        onChange={(e) => setVchSearch(e.target.value)}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                      <select
                        value={vchTypeFilter}
                        onChange={(e) => setVchTypeFilter(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                      >
                        <option value="ALL">All Types ({data.tally_vouchers.length})</option>
                        {Array.from(new Set(data.tally_vouchers.map((v) => v.voucher_type))).sort().map((vt) => (
                          <option key={vt} value={vt}>
                            {vt} ({data.tally_vouchers.filter((v) => v.voucher_type === vt).length})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Search ledger name or group..."
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  )}
                </div>

                {syncSubTab === 'ledgers' && (
                  <div className="max-h-[540px] overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-500">
                        <tr>
                          <th className="px-3 py-2.5">Ledger Name</th>
                          <th className="px-3 py-2.5">Under Group</th>
                          <th className="px-3 py-2.5 text-right">Opening Bal</th>
                          <th className="px-3 py-2.5 text-right">Closing Bal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(data.ledgers || [])
                          .filter((l) =>
                            !ledgerSearch ||
                            l.name.toLowerCase().includes(ledgerSearch.toLowerCase()) ||
                            l.parent_group.toLowerCase().includes(ledgerSearch.toLowerCase())
                          )
                          .slice(0, 300)
                          .map((l) => (
                            <tr key={l.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-medium text-slate-900">{l.name}</td>
                              <td className="px-3 py-2 text-slate-500">{l.parent_group}</td>
                              <td className="px-3 py-2 text-right font-mono text-slate-600">{l.opening_balance}</td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">{l.closing_balance}</td>
                            </tr>
                          ))}
                        {(data.ledgers || []).length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                              No ledgers synced yet. Run the `ledgers` SQL in Supabase and the agent will sync all 423 Tally ledgers automatically.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {syncSubTab === 'daybook' && (
                <div className="max-h-[540px] overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">Date</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5">Vch #</th>
                        <th className="px-3 py-2.5">Party / Narration</th>
                        <th className="px-3 py-2.5">Origin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.tally_vouchers
                        .filter((v) => (vchTypeFilter === 'ALL' ? true : v.voucher_type === vchTypeFilter))
                        .filter((v) =>
                          !vchSearch ||
                          (v.narration || '').toLowerCase().includes(vchSearch.toLowerCase()) ||
                          (v.voucher_number || '').toLowerCase().includes(vchSearch.toLowerCase()) ||
                          v.voucher_type.toLowerCase().includes(vchSearch.toLowerCase())
                        )
                        .sort((a, b) => {
                          if (a.origin !== b.origin) return a.origin === 'WEB_APP' ? -1 : 1;
                          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
                        })
                        .slice(0, vchTypeFilter === 'ALL' && !vchSearch ? 250 : 1000)
                        .map((v) => {
                          const raw = v.raw_data as {
                            entries?: Array<{ stockItemName: string; godownName: string; isDeemedPositive: boolean; actualQty: string }>;
                            outEntries?: Array<{ stockItemName: string; godownName: string; qty: number; unit: string }>;
                            inEntries?: Array<{ stockItemName: string; godownName: string; qty: number; unit: string }>;
                          } | null;
                          const entryCount =
                            (raw?.entries?.length || 0) +
                            (raw?.outEntries?.length || 0) +
                            (raw?.inEntries?.length || 0);
                          const isExpanded = expandedVoucherId === v.id;

                          return (
                            <React.Fragment key={v.id}>
                              <tr
                                onClick={() => setExpandedVoucherId(isExpanded ? null : v.id)}
                                className="cursor-pointer hover:bg-blue-50/40"
                              >
                                <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-600">{v.voucher_date}</td>
                                <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-900">
                                  {v.voucher_type}
                                  {entryCount > 0 && (
                                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                      {entryCount} items {isExpanded ? '▲' : '▼'}
                                    </span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-600">{v.voucher_number || '-'}</td>
                                <td className="px-3 py-2.5 text-slate-700">{v.narration}</td>
                                <td className="whitespace-nowrap px-3 py-2.5">
                                  <span
                                    className={`rounded-full px-2 py-0.5 font-semibold ${
                                      v.origin === 'WEB_APP' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                                    }`}
                                  >
                                    {v.origin === 'WEB_APP' ? 'Web App' : 'Tally'}
                                  </span>
                                </td>
                              </tr>
                              {isExpanded && entryCount > 0 && (
                                <tr className="bg-slate-50">
                                  <td colSpan={5} className="px-4 py-3">
                                    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3">
                                      {raw?.entries?.map((e, idx) => (
                                        <div key={idx} className="flex items-center justify-between text-xs">
                                          <div className="flex items-center gap-2">
                                            <span
                                              className={`rounded px-1.5 py-0.5 font-semibold ${
                                                e.isDeemedPositive ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                                              }`}
                                            >
                                              {e.isDeemedPositive ? 'IN' : 'OUT'}
                                            </span>
                                            <span className="font-medium text-slate-900">{e.stockItemName}</span>
                                          </div>
                                          <div className="flex items-center gap-4">
                                            <span className="font-mono font-semibold text-slate-800">{e.actualQty}</span>
                                            <span className="text-slate-500">{e.godownName}</span>
                                          </div>
                                        </div>
                                      ))}
                                      {raw?.outEntries?.map((e, idx) => (
                                        <div key={`o-${idx}`} className="flex items-center justify-between text-xs">
                                          <div className="flex items-center gap-2">
                                            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">OUT</span>
                                            <span className="font-medium text-slate-900">{e.stockItemName}</span>
                                          </div>
                                          <div className="flex items-center gap-4">
                                            <span className="font-mono font-semibold text-slate-800">{e.qty} {e.unit}</span>
                                            <span className="text-slate-500">{e.godownName}</span>
                                          </div>
                                        </div>
                                      ))}
                                      {raw?.inEntries?.map((e, idx) => (
                                        <div key={`i-${idx}`} className="flex items-center justify-between text-xs">
                                          <div className="flex items-center gap-2">
                                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700">IN</span>
                                            <span className="font-medium text-slate-900">{e.stockItemName}</span>
                                          </div>
                                          <div className="flex items-center gap-4">
                                            <span className="font-mono font-semibold text-slate-800">{e.qty} {e.unit}</span>
                                            <span className="text-slate-500">{e.godownName}</span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* NEW PRODUCTION ORDER MODAL */}
      {showNewOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleStartProduction}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Start New Production Order</h3>
              <button type="button" onClick={() => setShowNewOrderModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">1. Select Category</label>
                <select
                  value={prodCategoryFilter}
                  onChange={(e) => {
                    const cat = e.target.value as SmartCategory;
                    setProdCategoryFilter(cat);
                    const first = catalogOptions.find((c) => cat === 'ALL' || c.category === cat);
                    if (first) setNewProductId(first.id);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="ALL">All Categories ({catalogOptions.length})</option>
                  {SMART_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat} ({catalogOptions.filter((c) => c.category === cat).length})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">2. Product & Model (✓ = BOM Ready)</label>
                <select
                  value={newProductId}
                  onChange={(e) => setNewProductId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  {catalogOptions
                    .filter((c) => prodCategoryFilter === 'ALL' || c.category === prodCategoryFilter)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.hasBom ? '✓ ' : ''}{p.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={newQty}
                    onChange={(e) => setNewQty(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Assigned To</label>
                  <input
                    type="text"
                    value={newAssignedTo}
                    onChange={(e) => setNewAssignedTo(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Client / Batch Note</label>
                <input
                  type="text"
                  placeholder="Optional note"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewOrderModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === 'start'}
                className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                {busyAction === 'start' ? 'Starting...' : 'Start Production'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ITEM TRACEABILITY SLIDE-OVER DRAWER */}
      {selectedTraceItemId && stockMap.get(selectedTraceItemId) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-xs" onClick={() => setSelectedTraceItemId(null)}>
          <div
            className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const traceItem = stockMap.get(selectedTraceItemId)!;
              const prodUsages = data.production_consumptions.filter(
                (c) => c.stock_item_id === selectedTraceItemId
              );
              const tallyUsages = data.tally_vouchers
                .map((v) => {
                  const raw = v.raw_data as {
                    entries?: Array<{ stockItemName: string; godownName: string; isDeemedPositive: boolean; actualQty: string }>;
                    outEntries?: Array<{ stockItemName: string; godownName: string; qty: number; unit: string }>;
                    inEntries?: Array<{ stockItemName: string; godownName: string; qty: number; unit: string }>;
                  } | null;
                  const matched: Array<{ dir: 'IN' | 'OUT'; qty: string; godown: string }> = [];
                  raw?.entries?.forEach((e) => {
                    if (e.stockItemName.toLowerCase() === traceItem.name.toLowerCase()) {
                      matched.push({ dir: e.isDeemedPositive ? 'IN' : 'OUT', qty: e.actualQty, godown: e.godownName });
                    }
                  });
                  raw?.outEntries?.forEach((e) => {
                    if (e.stockItemName.toLowerCase() === traceItem.name.toLowerCase()) {
                      matched.push({ dir: 'OUT', qty: `${e.qty} ${e.unit}`, godown: e.godownName });
                    }
                  });
                  raw?.inEntries?.forEach((e) => {
                    if (e.stockItemName.toLowerCase() === traceItem.name.toLowerCase()) {
                      matched.push({ dir: 'IN', qty: `${e.qty} ${e.unit}`, godown: e.godownName });
                    }
                  });
                  return matched.length ? { v, matched } : null;
                })
                .filter((x): x is NonNullable<typeof x> => x !== null);

              return (
                <>
                  <div className="mb-4 flex items-start justify-between gap-2 border-b border-slate-100 pb-4">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                        Item Traceability
                      </span>
                      <h3 className="text-lg font-bold text-slate-900">{traceItem.name}</h3>
                      <p className="text-xs text-slate-500">{traceItem.category} • {traceItem.unit}</p>
                    </div>
                    <button onClick={() => setSelectedTraceItemId(null)} className="text-slate-400 hover:text-slate-600">
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="mb-5 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <div className="text-slate-500">Raw</div>
                      <div className="font-mono text-base font-bold text-slate-900">{traceItem.raw_material_stock}</div>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-2.5">
                      <div className="text-amber-700">Half Done</div>
                      <div className="font-mono text-base font-bold text-amber-800">{traceItem.half_finished_stock}</div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-2.5">
                      <div className="text-emerald-700">Completed</div>
                      <div className="font-mono text-base font-bold text-emerald-800">{traceItem.completed_stock}</div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {prodUsages.map((c) => {
                      const ord = data.production_orders.find((o) => o.id === c.production_order_id);
                      const prod = ord ? productMap.get(ord.product_id) : null;
                      return (
                        <div key={c.id} className="rounded-xl border border-blue-100 bg-blue-50/40 p-3 text-xs">
                          <div className="flex items-center justify-between font-semibold text-slate-900">
                            <span>{ord?.order_number} — {prod?.name}</span>
                            <span className="rounded bg-white px-1.5 py-0.5 text-slate-600">{c.stage}</span>
                          </div>
                          <div className="mt-1 font-mono text-slate-600">
                            Standard: {c.standard_qty} | Actual: {c.actual_qty}
                          </div>
                          {c.variance !== 0 && (
                            <div className="mt-1 font-semibold text-rose-600">
                              Variance: {c.variance > 0 ? `+${c.variance}` : c.variance}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {tallyUsages.slice(0, 25).map(({ v, matched }) => (
                      <div key={v.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                        <div className="flex items-center justify-between font-semibold text-slate-900">
                          <span>[{v.voucher_type}] {v.voucher_number ? `#${v.voucher_number}` : ''}</span>
                          <span className="font-mono text-slate-500">{v.voucher_date}</span>
                        </div>
                        {matched.map((m, idx) => (
                          <div key={idx} className="mt-1.5 flex items-center justify-between">
                            <span className={`rounded px-1.5 py-0.5 font-semibold ${m.dir === 'IN' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                              {m.dir}
                            </span>
                            <span className="font-mono font-semibold text-slate-800">{m.qty}</span>
                            <span className="text-slate-500">{m.godown}</span>
                          </div>
                        ))}
                      </div>
                    ))}

                    {prodUsages.length === 0 && tallyUsages.length === 0 && (
                      <p className="py-6 text-center text-xs text-slate-400">
                        No production orders or Tally vouchers recorded for this item yet.
                      </p>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* STOCK ADJUSTMENT MODAL */}
      {adjustItemId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <form onSubmit={handleAdjustStock} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">
              Adjust Stock: {stockMap.get(adjustItemId)?.name}
            </h3>
            <p className="mb-4 text-xs text-slate-500">Updates inventory and posts a Stock Journal to TallyPrime.</p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Godown</label>
                <select
                  value={adjustGodown}
                  onChange={(e) => setAdjustGodown(e.target.value as typeof adjustGodown)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="Raw Material">Raw Material</option>
                  <option value="Half Finished">Half Finished</option>
                  <option value="Completed Product">Completed Product</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Quantity Change (+ to add, - to deduct)</label>
                <input
                  type="number"
                  step="0.1"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  required
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setAdjustItemId(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">
                Cancel
              </button>
              <button type="submit" disabled={busyAction === 'adjust'} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
                Save & Sync
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: number;
  sub: string;
  accent: 'blue' | 'amber' | 'emerald' | 'rose' | 'slate';
}) {
  const colors = {
    blue: 'border-blue-100 bg-white text-blue-700',
    amber: 'border-amber-100 bg-white text-amber-700',
    emerald: 'border-emerald-100 bg-white text-emerald-700',
    rose: 'border-rose-100 bg-white text-rose-700',
    slate: 'border-slate-200 bg-white text-slate-800',
  };
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${colors[accent]}`}>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
      <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>
    </div>
  );
}

function VarianceBadge({ variance, unit }: { variance: number; unit: string }) {
  if (variance === 0) {
    return <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">Exact</span>;
  }
  if (variance > 0) {
    return <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">+{variance} {unit} Extra</span>;
  }
  return <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700">{variance} {unit} Less</span>;
}
