import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Package,
  RefreshCw,
} from 'lucide-react';
import { apiFetch, ApiError, formatBRL, formatDateTime, formatMonthLong } from '../lib/api';
import type { DashboardPayload, PublicUser } from '../types';

interface DashboardViewProps {
  currentUser: PublicUser;
  refreshTrigger: number;
  onOpenMovementModal: (type: 'VENDA' | 'ENTRADA', productId?: string) => void;
  onNavigate: (tab: 'products' | 'movements' | 'reports') => void;
}

export function DashboardView({
  currentUser,
  refreshTrigger,
  onOpenMovementModal,
  onNavigate,
}: DashboardViewProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  async function loadDashboard(monthParam?: string) {
    setLoading(true);
    setError(null);
    try {
      const qs = monthParam ? `?month=${encodeURIComponent(monthParam)}` : '';
      const res = await apiFetch<DashboardPayload>(`/api/dashboard${qs}`);
      setData(res);
      if (!selectedMonth) {
        setSelectedMonth(res.selectedMonth);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar painel.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard(selectedMonth || undefined);
  }, [selectedMonth, refreshTrigger]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-800 flex items-center justify-between">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => loadDashboard(selectedMonth || undefined)}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 rounded-lg hover:bg-red-50"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!data) return null;

  const maxChartVal = Math.max(
    1,
    ...data.monthlySeries.map((pt) => (data.canViewFinancials ? pt.revenue : pt.unitsSold))
  );

  const activePoint =
    data.monthlySeries.find((p) => p.month === hoveredMonth) ||
    data.monthlySeries[data.monthlySeries.length - 1];

  return (
    <div className="space-y-6">
      {/* Header controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Visão Geral de Operações
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Acompanhe desempenho de revenda, alertas de reposição e movimentações recentes.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <select
            aria-label="Selecionar mês de referência"
            value={data.selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          >
            {data.availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLong(m)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadDashboard(data.selectedMonth)}
            aria-label="Atualizar dados"
            className="p-2 text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {data.canViewFinancials ? (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Lucro Líquido Mensal</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-2">
              {formatBRL(data.kpis.monthlyProfit ?? 0)}
            </p>
            <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
              Margem média {(data.kpis.monthlyMarginPercent ?? 0).toFixed(1)}%
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Produtos Ativos</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-2">
              {data.kpis.activeProducts}
            </p>
            <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
              {data.kpis.totalStockUnits} un. em estoque
            </p>
          </div>
        )}

        {data.canViewFinancials ? (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Receita Bruta de Revenda</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-2">
              {formatBRL(data.kpis.monthlyRevenue ?? 0)}
            </p>
            <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
              CMV: {formatBRL(data.kpis.monthlyCost ?? 0)}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Saldo Total em Estoque</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-2">
              {data.kpis.totalStockUnits} un.
            </p>
            <p className="text-xs text-slate-500 mt-2">Disponível para revenda</p>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Unidades Vendidas no Mês</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-2">
            {data.kpis.monthlyUnitsSold} un.
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
            {data.kpis.activeProducts} SKUs ativos · {data.kpis.totalStockUnits} un. atuais
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Notificações de Estoque Baixo</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums mt-2 ${
              data.kpis.lowStockCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {data.kpis.lowStockCount} {data.kpis.lowStockCount === 1 ? 'item' : 'itens'}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
            {data.kpis.outOfStockCount > 0
              ? `${data.kpis.outOfStockCount} esgotado(s) no catálogo`
              : 'Nenhum item zerado'}
          </p>
        </div>
      </div>

      {/* Main Split: Chart + Low Stock Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* Monthly Evolution Chart */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {data.canViewFinancials
                  ? 'Evolução Mensal: Receita e Lucro'
                  : 'Evolução Mensal de Unidades Vendidas'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Últimos 6 meses apurados por baixas de revenda
              </p>
            </div>
            {activePoint && (
              <div className="text-xs text-slate-600 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                <span className="font-semibold text-slate-900">{activePoint.label}</span>
                {data.canViewFinancials ? (
                  <>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span>Rec: {formatBRL(activePoint.revenue)}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="text-emerald-700 font-semibold">
                      Lucro: {formatBRL(activePoint.profit)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span>{activePoint.unitsSold} unidades vendidas</span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-6 gap-3 items-end h-52 pt-4 border-b border-slate-200 pb-2">
            {data.monthlySeries.map((pt) => {
              const primaryHeight = data.canViewFinancials
                ? Math.max(4, Math.round((pt.revenue / maxChartVal) * 160))
                : Math.max(4, Math.round((pt.unitsSold / maxChartVal) * 160));
              const profitHeight = data.canViewFinancials
                ? Math.max(2, Math.round((Math.max(0, pt.profit) / maxChartVal) * 160))
                : 0;

              return (
                <div
                  key={pt.month}
                  onMouseEnter={() => setHoveredMonth(pt.month)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className="flex flex-col items-center justify-end h-full group cursor-pointer"
                >
                  <div className="w-full flex items-end justify-center gap-1.5 flex-1">
                    <div
                      style={{ height: `${primaryHeight}px` }}
                      className="w-5 sm:w-6 bg-sky-700/85 group-hover:bg-sky-800 rounded-t transition-all"
                      title={
                        data.canViewFinancials
                          ? `Receita ${pt.label}: ${formatBRL(pt.revenue)}`
                          : `Vendidos ${pt.label}: ${pt.unitsSold} un.`
                      }
                    />
                    {data.canViewFinancials && (
                      <div
                        style={{ height: `${profitHeight}px` }}
                        className="w-5 sm:w-6 bg-emerald-600 group-hover:bg-emerald-700 rounded-t transition-all"
                        title={`Lucro ${pt.label}: ${formatBRL(pt.profit)}`}
                      />
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 mt-2">{pt.label}</span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between mt-4 text-xs text-slate-600">
            <div className="flex items-center gap-5">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-700 inline-block" />
                {data.canViewFinancials ? 'Receita Bruta' : 'Unidades Vendidas'}
              </span>
              {data.canViewFinancials && (
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600 inline-block" />
                  Lucro Líquido
                </span>
              )}
            </div>
            {data.canViewFinancials && (
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-emerald-700 hover:text-emerald-800 font-medium inline-flex items-center gap-1 whitespace-nowrap"
              >
                Ver relatório por produto
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Low Stock Alert Panel */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Alertas de Reposição</h2>
              <p className="text-xs text-slate-500 mt-0.5">Itens abaixo ou no limite mínimo</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-sky-800 hover:underline whitespace-nowrap"
            >
              Ver catálogo
            </button>
          </div>

          {data.lowStockProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-slate-500">
              <Package className="h-8 w-8 text-emerald-700/70 mb-2" />
              <p className="text-sm font-medium text-slate-800">Estoque saudável</p>
              <p className="text-xs text-slate-500 mt-1">
                Todos os produtos ativos estão acima do estoque mínimo.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {data.lowStockProducts.slice(0, 5).map((item) => {
                const isZero = item.stock === 0;
                return (
                  <div key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        <span>{item.sku}</span>
                        <span aria-hidden="true">·</span>
                        <span className={isZero ? 'text-red-700 font-semibold' : 'text-amber-700 font-semibold'}>
                          {isZero ? 'Esgotado (0)' : `${item.stock} un.`}
                        </span>
                        <span aria-hidden="true">/</span>
                        <span>Mín {item.minStock}</span>
                      </div>
                    </div>
                    {currentUser.permissions.stockEntry && (
                      <button
                        type="button"
                        onClick={() => onOpenMovementModal('ENTRADA', item.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Repor
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split: Top Profit Products (if permitted) + Recent Movements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {data.canViewFinancials && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Produtos Mais Lucrativos ({formatMonthLong(data.selectedMonth)})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Classificados por lucro líquido apurado</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
              >
                Detalhar todos
              </button>
            </div>
            {data.topProducts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Nenhuma venda registrada neste mês ainda.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 bg-slate-50/70">
                      <th className="py-2.5 px-4">Produto</th>
                      <th className="py-2.5 px-3 text-right">Qtd.</th>
                      <th className="py-2.5 px-3 text-right">Receita</th>
                      <th className="py-2.5 px-4 text-right">Lucro Mensal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {data.topProducts.map((row) => (
                      <tr key={row.productId} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-slate-900 truncate max-w-[210px]">{row.name}</p>
                          <p className="text-xs text-slate-500 font-mono">
                            {row.sku} · Margem {row.marginPercent}%
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {row.unitsSold}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatBRL(row.grossRevenue)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {formatBRL(row.netProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Recent Movements */}
        <div
          className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${
            data.canViewFinancials ? '' : 'lg:col-span-2'
          }`}
        >
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Movimentações Recentes</h2>
              <p className="text-xs text-slate-500 mt-0.5">Últimas baixas de revenda e entradas registradas</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('movements')}
              className="text-xs font-medium text-sky-800 hover:underline whitespace-nowrap"
            >
              Ver histórico
            </button>
          </div>
          {data.recentMovements.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhuma movimentação registrada.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentMovements.slice(0, 6).map((mov) => {
                const isEntry = mov.type === 'ENTRADA';
                return (
                  <div key={mov.id} className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`mt-0.5 p-1.5 rounded-md border ${
                          isEntry
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : mov.type === 'VENDA'
                              ? 'bg-sky-50 border-sky-200 text-sky-800'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        {isEntry ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : mov.type === 'VENDA' ? (
                          <ArrowDownRight className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{mov.productName}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {mov.type === 'VENDA' ? 'Revenda' : mov.type === 'ENTRADA' ? 'Entrada' : mov.type}
                          {' · '}
                          {mov.channelOrReason}
                          {' · '}
                          {mov.actorName}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-mono tabular-nums font-semibold ${
                          isEntry ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {isEntry ? `+${mov.quantity}` : `-${mov.quantity}`} un.
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatDateTime(mov.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
