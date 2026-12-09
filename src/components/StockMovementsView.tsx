import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Download, Plus, AlertTriangle } from 'lucide-react';
import { apiFetch, ApiError, downloadCsv, formatBRL, formatDateTime } from '../lib/api';
import type { Product, PublicUser, StockMovement } from '../types';

interface StockMovementsViewProps {
  products: Product[];
  currentUser: PublicUser;
  refreshTrigger: number;
  onOpenMovementModal: (type: 'VENDA' | 'ENTRADA', productId?: string) => void;
}

export function StockMovementsView({
  products,
  currentUser,
  refreshTrigger,
  onOpenMovementModal,
}: StockMovementsViewProps) {
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'VENDA' | 'ENTRADA' | 'PERDA' | 'AJUSTE'>('ALL');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [canViewFinancials, setCanViewFinancials] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadMovements() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'ALL') params.set('type', typeFilter);
      if (productFilter !== 'ALL') params.set('productId', productFilter);
      const res = await apiFetch<{ movements: StockMovement[]; canViewFinancials: boolean }>(
        `/api/movements?${params.toString()}`
      );
      setMovements(res.movements);
      setCanViewFinancials(res.canViewFinancials);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar movimentações.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMovements();
  }, [typeFilter, productFilter, refreshTrigger]);

  function handleExportCsv() {
    const headers = canViewFinancials
      ? ['Data', 'Tipo', 'SKU', 'Produto', 'Quantidade', 'Canal/Motivo', 'Cliente', 'Receita', 'Lucro', 'Responsável']
      : ['Data', 'Tipo', 'SKU', 'Produto', 'Quantidade', 'Canal/Motivo', 'Cliente', 'Responsável'];

    const rows = movements.map((m) =>
      canViewFinancials
        ? [
            formatDateTime(m.createdAt),
            m.type,
            m.productSku,
            m.productName,
            m.quantity,
            m.channelOrReason,
            m.customerName,
            m.totalRevenue.toFixed(2),
            m.profit.toFixed(2),
            m.actorName,
          ]
        : [
            formatDateTime(m.createdAt),
            m.type,
            m.productSku,
            m.productName,
            m.quantity,
            m.channelOrReason,
            m.customerName,
            m.actorName,
          ]
    );
    downloadCsv('formulaplus_movimentacoes.csv', headers, rows);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Baixa de Estoque & Movimentações
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Histórico de saídas por revenda, reposições de lote, perdas e ajustes manuais.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={movements.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>

          {currentUser.permissions.stockEntry && (
            <button
              type="button"
              onClick={() => onOpenMovementModal('ENTRADA')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Entrada
            </button>
          )}

          {currentUser.permissions.stockWriteOff && (
            <button
              type="button"
              onClick={() => onOpenMovementModal('VENDA')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowDownRight className="h-3.5 w-3.5" />
              Registrar Baixa
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'Todas' },
              { id: 'VENDA', label: 'Vendas / Revenda' },
              { id: 'ENTRADA', label: 'Entradas' },
              { id: 'PERDA', label: 'Perdas' },
              { id: 'AJUSTE', label: 'Ajustes' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                typeFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filtrar por produto"
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 max-w-xs focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
        >
          <option value="ALL">Todos os produtos</option>
          {products.filter((p) => p.active).map((p) => (
            <option key={p.id} value={p.id}>
              {p.sku} · {p.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading && movements.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando movimentações...</div>
        ) : movements.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Nenhuma movimentação encontrada para os filtros selecionados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-4">Data / Hora</th>
                  <th className="py-3 px-3">Tipo</th>
                  <th className="py-3 px-3">Produto</th>
                  <th className="py-3 px-3">Canal / Motivo</th>
                  <th className="py-3 px-3 text-right">Qtd.</th>
                  {canViewFinancials && <th className="py-3 px-3 text-right">Receita</th>}
                  {canViewFinancials && <th className="py-3 px-3 text-right">Lucro</th>}
                  <th className="py-3 px-4">Operador</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {movements.map((m) => {
                  const isEntry = m.type === 'ENTRADA';
                  const isSale = m.type === 'VENDA';
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(m.createdAt)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isEntry ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            Entrada
                          </span>
                        ) : isSale ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-800">
                            <ArrowDownRight className="h-3.5 w-3.5" />
                            Revenda
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {m.type === 'PERDA' ? 'Perda' : 'Ajuste'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-slate-900">{m.productName}</p>
                        <p className="text-xs text-slate-500 font-mono">{m.productSku}</p>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        <p className="text-slate-800">{m.channelOrReason}</p>
                        {m.customerName && m.customerName !== 'Não informado' && (
                          <p className="text-slate-500">{m.customerName}</p>
                        )}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          isEntry ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {isEntry ? `+${m.quantity}` : `-${m.quantity}`}
                      </td>
                      {canViewFinancials && (
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {isSale ? formatBRL(m.totalRevenue) : '—'}
                        </td>
                      )}
                      {canViewFinancials && (
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                            m.profit > 0
                              ? 'text-emerald-700'
                              : m.profit < 0
                                ? 'text-red-700'
                                : 'text-slate-400'
                          }`}
                        >
                          {m.profit !== 0 ? formatBRL(m.profit) : '—'}
                        </td>
                      )}
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">{m.actorName}</td>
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
}
