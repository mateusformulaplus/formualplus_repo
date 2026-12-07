import { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import {
  apiFetch,
  ApiError,
  downloadCsv,
  formatBRL,
  formatDateTime,
  formatMonthLong,
} from '../lib/api';
import type { MonthlyProfitReportPayload } from '../types';

interface ReportsViewProps {
  refreshTrigger: number;
}

export function ReportsView({ refreshTrigger }: ReportsViewProps) {
  const [month, setMonth] = useState<string>('');
  const [category, setCategory] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [report, setReport] = useState<MonthlyProfitReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadReport(targetMonth?: string) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (targetMonth) params.set('month', targetMonth);
      if (category !== 'ALL') params.set('category', category);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiFetch<MonthlyProfitReportPayload>(
        `/api/reports/monthly-profit?${params.toString()}`
      );
      setReport(res);
      if (!month) setMonth(res.month);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao gerar relatório.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport(month || undefined);
  }, [month, category, search, refreshTrigger]);

  const categories = useMemo(() => {
    if (!report) return [];
    const set = new Set<string>();
    report.rows.forEach((r) => set.add(r.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [report]);

  const displayedSales = useMemo(() => {
    if (!report) return [];
    if (!selectedProductId) return report.sales;
    return report.sales.filter((s) => s.productId === selectedProductId);
  }, [report, selectedProductId]);

  const selectedProductRow = useMemo(() => {
    if (!report || !selectedProductId) return null;
    return report.rows.find((r) => r.productId === selectedProductId) || null;
  }, [report, selectedProductId]);

  function exportProductProfitCsv() {
    if (!report) return;
    const headers = [
      'Mês',
      'SKU',
      'Produto',
      'Categoria',
      'Unidades Vendidas',
      'Receita Bruta (R$)',
      'Custo CMV (R$)',
      'Lucro Líquido Mensal (R$)',
      'Margem (%)',
      'Participação no Lucro (%)',
    ];
    const rows = report.rows.map((r) => [
      formatMonthLong(report.month),
      r.sku,
      r.name,
      r.category,
      r.unitsSold,
      r.grossRevenue.toFixed(2),
      r.totalCost.toFixed(2),
      r.netProfit.toFixed(2),
      r.marginPercent.toFixed(1),
      r.profitSharePercent.toFixed(1),
    ]);
    downloadCsv(`formulaplus_lucro_mensal_${report.month}.csv`, headers, rows);
  }

  function exportSalesLedgerCsv() {
    if (!report) return;
    const headers = [
      'Data/Hora',
      'SKU',
      'Produto',
      'Canal',
      'Cliente',
      'Quantidade',
      'Preço Unit. (R$)',
      'Receita Total (R$)',
      'Custo Total (R$)',
      'Lucro Líquido (R$)',
      'Operador',
    ];
    const rows = displayedSales.map((s) => [
      formatDateTime(s.createdAt),
      s.productSku,
      s.productName,
      s.channelOrReason,
      s.customerName,
      s.quantity,
      s.unitPrice.toFixed(2),
      s.totalRevenue.toFixed(2),
      s.totalCost.toFixed(2),
      s.profit.toFixed(2),
      s.actorName,
    ]);
    downloadCsv(`formulaplus_vendas_${report.month}.csv`, headers, rows);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Relatórios de Vendas & Lucro Mensal
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Apuração mensal de receita, custo de mercadoria vendida (CMV) e lucro líquido por produto.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={exportProductProfitCsv}
            disabled={!report || report.rows.length === 0}
            className=" cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV Lucro por Produto
          </button>
          <button
            type="button"
            onClick={exportSalesLedgerCsv}
            disabled={!report || displayedSales.length === 0}
            className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV Vendas Detalhadas
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <select
            aria-label="Mês de apuração"
            value={month || report?.month || ''}
            onChange={(e) => {
              setSelectedProductId(null);
              setMonth(e.target.value);
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          >
            {report?.availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLong(m)}
              </option>
            ))}
            <option value="ALL">Todo o período</option>
          </select>

          <select
            aria-label="Categoria"
            value={category}
            onChange={(e) => {
              setSelectedProductId(null);
              setCategory(e.target.value);
            }}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          >
            <option value="ALL">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="relative flex-1 max-w-xs">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar produto ou SKU..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
        </div>

        {selectedProductRow && (
          <button
            type="button"
            onClick={() => setSelectedProductId(null)}
            className="text-xs font-medium text-sky-800 hover:underline whitespace-nowrap"
          >
            Limpar seleção: {selectedProductRow.sku}
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      {report && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Unidades Vendidas</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {report.summary.totalUnitsSold} un.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Receita Bruta</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {formatBRL(report.summary.totalRevenue)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Custo Total (CMV)</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-700 mt-1">
              {formatBRL(report.summary.totalCost)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Lucro Líquido</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
              {formatBRL(report.summary.totalProfit)}
            </p>
          </div>
          <div className="col-span-2 lg:col-span-1 bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Margem Média</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {report.summary.averageMarginPercent.toFixed(1)}%
            </p>
          </div>
        </div>
      )}

      {/* Table 1: Monthly Profit per Product */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Lucro Mensal por Produto
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Clique em um produto para filtrar as vendas individuais na tabela abaixo.
            </p>
          </div>
          {report && (
            <span className="text-xs font-mono text-slate-500">
              {report.rows.length} produtos listados
            </span>
          )}
        </div>

        {loading && !report ? (
          <div className="p-8 text-center text-sm text-slate-500">Calculando apuração mensal...</div>
        ) : !report || report.rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Nenhum produto encontrado para o período selecionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-4">Produto / SKU</th>
                  <th className="py-3 px-3 text-right">Qtd. Vendida</th>
                  <th className="py-3 px-3 text-right">Receita Bruta</th>
                  <th className="py-3 px-3 text-right">Custo (CMV)</th>
                  <th className="py-3 px-3 text-right">Lucro Mensal</th>
                  <th className="py-3 px-3 text-right">Margem</th>
                  <th className="py-3 px-4 text-right">Part. Lucro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {report.rows.map((row) => {
                  const isSelected = selectedProductId === row.productId;
                  return (
                    <tr
                      key={row.productId}
                      onClick={() =>
                        setSelectedProductId((prev) =>
                          prev === row.productId ? null : row.productId
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{row.name}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{row.sku}</span>
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span>{row.category}</span>
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                        {row.unitsSold}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                        {formatBRL(row.grossRevenue)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                        {formatBRL(row.totalCost)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${
                          row.netProfit > 0 ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {formatBRL(row.netProfit)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.marginPercent.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                            <div
                              style={{ width: `${Math.min(100, row.profitSharePercent)}%` }}
                              className="h-full bg-emerald-600"
                            />
                          </div>
                          <span className="font-mono tabular-nums text-xs text-slate-600 w-11 text-right">
                            {row.profitSharePercent.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Table 2: Detailed Sales Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {selectedProductRow
                ? `Vendas de ${selectedProductRow.name}`
                : 'Detalhamento de Vendas do Período'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Todas as baixas por revenda realizadas no período selecionado
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {displayedSales.length} lançamento(s)
          </span>
        </div>

        {displayedSales.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhuma venda registrada para este filtro.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Data / Hora</th>
                  <th className="py-2.5 px-3">Produto</th>
                  <th className="py-2.5 px-3">Canal / Cliente</th>
                  <th className="py-2.5 px-3 text-right">Qtd.</th>
                  <th className="py-2.5 px-3 text-right">Receita</th>
                  <th className="py-2.5 px-3 text-right">Lucro</th>
                  <th className="py-2.5 px-4">Vendedor / Operador</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayedSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(s.createdAt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-slate-900">{s.productName}</p>
                      <p className="text-xs text-slate-500 font-mono">{s.productSku}</p>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700">
                      <p>{s.channelOrReason}</p>
                      {s.customerName && s.customerName !== 'Não informado' && (
                        <p className="text-slate-500">{s.customerName}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {s.quantity}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatBRL(s.totalRevenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatBRL(s.profit)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {s.actorName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
