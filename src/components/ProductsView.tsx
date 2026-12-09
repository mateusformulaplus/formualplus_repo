import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  PackagePlus,
  Plus,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, ApiError, formatBRL } from '../lib/api';
import type { Product, ProductCategory, PublicUser } from '../types';

interface ProductsViewProps {
  products: Product[];
  canViewCost: boolean;
  currentUser: PublicUser;
  loading: boolean;
  onRefresh: () => void;
  onOpenMovementModal: (type: 'VENDA' | 'ENTRADA', productId?: string) => void;
}

const DEFAULT_CATEGORIES = [
  'Suplementos',
  'Vitaminas & Minerais',
  'Dermocosméticos',
  'Nutrição Esportiva',
  'Fitoterápicos',
];

export function ProductsView({
  products,
  canViewCost,
  currentUser,
  loading,
  onRefresh,
  onOpenMovementModal,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'OUT' | 'INACTIVE'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Form state
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Suplementos');
  const [unit, setUnit] = useState('Frasco');
  const [costPrice, setCostPrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState('10');
  const [active, setActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [managedCategories, setManagedCategories] = useState<ProductCategory[]>([]);
  const [statusModalProduct, setStatusModalProduct] = useState<Product | null>(null);

  const canManage = currentUser.permissions.manageProducts;
  const canEntry = currentUser.permissions.stockEntry;
  const canWriteOff = currentUser.permissions.stockWriteOff;

  const categories = useMemo(() => {
    const set = new Set(managedCategories.map((item) => item.name));
    DEFAULT_CATEGORIES.forEach((category) => set.add(category));
    products.forEach((p) => set.add(p.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [managedCategories, products]);

  useEffect(() => {
    let cancelled = false;
    async function loadCategories() {
      try {
        const res = await apiFetch<{ categories: ProductCategory[] }>('/api/categories');
        if (!cancelled) {
          setManagedCategories(res.categories);
        }
      } catch {
        if (!cancelled) setManagedCategories([]);
      }
    }
    loadCategories();
    return () => {
      cancelled = true;
    };
  }, []);

  async function reloadCategories() {
    try {
      const res = await apiFetch<{ categories: ProductCategory[] }>('/api/categories');
      setManagedCategories(res.categories);
    } catch {
      setManagedCategories([]);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (stockFilter === 'LOW' && !(p.active && p.stock > 0 && p.stock <= p.minStock)) return false;
      if (stockFilter === 'OUT' && !(p.active && p.stock === 0)) return false;
      if (stockFilter === 'INACTIVE' && p.active) return false;
      if (stockFilter === 'ALL' && !p.active) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, search, categoryFilter, stockFilter]);

  function openCreateModal() {
    void reloadCategories();
    setEditingProduct(null);
    setSku('');
    setName('');
    setCategory(categories[0] ?? 'Suplementos');
    setUnit('Frasco');
    setCostPrice('');
    setSalePrice('');
    setStock('10');
    setMinStock('5');
    setActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(p: Product) {
    void reloadCategories();
    setEditingProduct(p);
    setSku(p.sku);
    setName(p.name);
    setCategory(p.category);
    setUnit(p.unit);
    setCostPrice(String(p.costPrice));
    setSalePrice(String(p.salePrice));
    setStock(String(p.stock));
    setMinStock(String(p.minStock));
    setActive(p.active);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      if (editingProduct) {
        await apiFetch(`/api/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            sku: sku.trim(),
            name: name.trim(),
            category: category.trim(),
            unit: unit.trim(),
            costPrice: Number(costPrice),
            salePrice: Number(salePrice),
            minStock: Number(minStock),
            active,
          }),
        });
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            sku: sku.trim(),
            name: name.trim(),
            category: category.trim(),
            unit: unit.trim(),
            costPrice: Number(costPrice),
            salePrice: Number(salePrice),
            stock: Number(stock),
            minStock: Number(minStock),
          }),
        });
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Erro ao salvar produto.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleProductActive(p: Product) {
    const nextActive = !p.active;
    setSubmitting(true);
    setFormError(null);
    try {
      await apiFetch(`/api/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: nextActive }),
      });
      setStatusModalProduct(null);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Erro ao alterar o status do produto.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Produtos para Revenda
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Catálogo ativo, controle de estoque mínimo, custos e margens unitárias.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Novo Produto
          </button>
        )}
      </div>

      {/* Filters bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, SKU ou categoria..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>

          <select
            aria-label="Filtrar por categoria"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          >
            <option value="ALL">Todas as categorias</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'Ativos' },
              { id: 'LOW', label: 'Estoque Baixo' },
              { id: 'OUT', label: 'Esgotados' },
              { id: 'INACTIVE', label: 'Inativos' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStockFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                stockFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading && products.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando catálogo...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">Nenhum produto encontrado</p>
            <p className="text-xs text-slate-500 mt-1">
              Ajuste os filtros ou cadastre um novo produto para revenda.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                <Plus className="h-4 w-4" />
                Cadastrar Primeiro Produto
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-4">SKU / Produto</th>
                  {canViewCost && <th className="py-3 px-3 text-right">Custo</th>}
                  <th className="py-3 px-3 text-right">Revenda</th>
                  {canViewCost && <th className="py-3 px-3 text-right">Margem</th>}
                  <th className="py-3 px-3 text-right">Estoque / Mín.</th>
                  <th className="py-3 px-3">Situação</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((p) => {
                  const isOut = p.stock === 0;
                  const isLow = p.stock > 0 && p.stock <= p.minStock;
                  const unitProfit = p.salePrice - p.costPrice;
                  const marginPct = p.salePrice > 0 ? (unitProfit / p.salePrice) * 100 : 0;

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{p.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono">{p.sku}</span>
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span>{p.category}</span>
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span>{p.unit}</span>
                        </p>
                      </td>
                      {canViewCost && (
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {formatBRL(p.costPrice)}
                        </td>
                      )}
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatBRL(p.salePrice)}
                      </td>
                      {canViewCost && (
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">
                          {marginPct.toFixed(1)}%
                        </td>
                      )}
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            isOut ? 'text-red-700' : isLow ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {p.stock}
                        </span>
                        <span className="text-slate-400"> / {p.minStock}</span>
                      </td>
                      <td className="py-3 px-3">
                        {!p.active ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                            <XCircle className="h-3.5 w-3.5 text-slate-400" />
                            Inativo
                          </span>
                        ) : isOut ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                            <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
                            Esgotado
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                            Estoque Baixo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Normal
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {canWriteOff && p.active && p.stock > 0 && (
                            <button
                              type="button"
                              onClick={() => onOpenMovementModal('VENDA', p.id)}
                              className="px-2.5 py-1 text-xs font-medium text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors whitespace-nowrap"
                            >
                              Baixa
                            </button>
                          )}
                          {canEntry && (
                            <button
                              type="button"
                              onClick={() => onOpenMovementModal('ENTRADA', p.id)}
                              title="Repor estoque"
                              className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap inline-flex items-center gap-1"
                            >
                              <PackagePlus className="h-3.5 w-3.5" />
                              Repor
                            </button>
                          )}
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                aria-label={`Editar ${p.name}`}
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setStatusModalProduct(p)}
                                aria-label={`${p.active ? 'Inativar' : 'Ativar'} ${p.name}`}
                                title={p.active ? 'Inativar produto' : 'Ativar produto'}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap ${
                                  p.active
                                    ? 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100'
                                    : 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                                }`}
                              >
                                {p.active ? (
                                  <XCircle className="h-3.5 w-3.5" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                {p.active ? 'Inativar' : 'Ativar'}
                              </button>
                            </>
                          )}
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

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                {editingProduct ? 'Editar Produto' : 'Novo Produto para Revenda'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {formError}
                </div>
              )}

              {statusModalProduct && (
                <div
                  className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="status-modal-title"
                >
                  <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                    <div className="px-6 py-5 flex items-start gap-3">
                      <span
                        className={`mt-0.5 h-9 w-9 shrink-0 rounded-full flex items-center justify-center ${
                          statusModalProduct.active ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {statusModalProduct.active ? (
                          <AlertTriangle className="h-5 w-5" />
                        ) : (
                          <CheckCircle2 className="h-5 w-5" />
                        )}
                      </span>
                      <div>
                        <h2 id="status-modal-title" className="text-base font-semibold text-slate-900">
                          {statusModalProduct.active ? 'Inativar produto?' : 'Ativar produto?'}
                        </h2>
                        <p className="text-sm text-slate-500 mt-1 leading-5">
                          {statusModalProduct.active
                            ? `O produto "${statusModalProduct.name}" continuará disponível no histórico, mas sairá das operações e do catálogo ativo.`
                            : `O produto "${statusModalProduct.name}" voltará a aparecer no catálogo e poderá receber movimentações novamente.`}
                        </p>
                      </div>
                    </div>
                    <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setStatusModalProduct(null)}
                        disabled={submitting}
                        className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-60 rounded-lg"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleProductActive(statusModalProduct)}
                        disabled={submitting}
                        className={`px-4 py-2 text-xs font-medium text-white disabled:opacity-60 rounded-lg ${
                          statusModalProduct.active ? 'bg-slate-700 hover:bg-slate-800' : 'bg-emerald-700 hover:bg-emerald-800'
                        }`}
                      >
                        {submitting
                          ? 'Processando...'
                          : statusModalProduct.active
                            ? 'Inativar produto'
                            : 'Ativar produto'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {statusModalProduct && (
                <div
                  className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="status-modal-title"
                >
                  <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                    <div className="px-6 py-5 flex items-start gap-3">
                      <span
                        className={`mt-0.5 h-9 w-9 shrink-0 rounded-full flex items-center justify-center ${
                          statusModalProduct.active
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {statusModalProduct.active ? (
                          <AlertTriangle className="h-5 w-5" />
                        ) : (
                          <CheckCircle2 className="h-5 w-5" />
                        )}
                      </span>
                      <div>
                        <h2 id="status-modal-title" className="text-base font-semibold text-slate-900">
                          {statusModalProduct.active ? 'Inativar produto?' : 'Ativar produto?'}
                        </h2>
                        <p className="text-sm text-slate-500 mt-1 leading-5">
                          {statusModalProduct.active
                            ? `O produto "${statusModalProduct.name}" continuará disponível no histórico, mas sairá das operações e do catálogo ativo.`
                            : `O produto "${statusModalProduct.name}" voltará a aparecer no catálogo e poderá receber movimentações novamente.`}
                        </p>
                      </div>
                    </div>
                    <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setStatusModalProduct(null)}
                        disabled={submitting}
                        className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-60 rounded-lg"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleProductActive(statusModalProduct)}
                        disabled={submitting}
                        className={`px-4 py-2 text-xs font-medium text-white disabled:opacity-60 rounded-lg ${
                          statusModalProduct.active
                            ? 'bg-slate-700 hover:bg-slate-800'
                            : 'bg-emerald-700 hover:bg-emerald-800'
                        }`}
                      >
                        {submitting
                          ? 'Processando...'
                          : statusModalProduct.active
                            ? 'Inativar produto'
                            : 'Ativar produto'}
                      </button>
                    </div>
                  </div>
                </div>
              )}


              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="prod-sku" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Código SKU
                  </label>
                  <input
                    id="prod-sku"
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value.toUpperCase())}
                    placeholder="FP-SUP-009"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nome do Produto
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Glutamina L-Pure 300g"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prod-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Categoria
                  </label>
                  <select
                    id="prod-cat"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="prod-unit" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Unidade de Medida
                  </label>
                  <input
                    id="prod-unit"
                    type="text"
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="Frasco, Pote, Caixa..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="prod-cost" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Custo (R$)
                  </label>
                  <input
                    id="prod-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                <div>
                  <label htmlFor="prod-sale" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Revenda (R$)
                  </label>
                  <input
                    id="prod-sale"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                {!editingProduct && (
                  <div>
                    <label htmlFor="prod-stock" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Estoque Inicial
                    </label>
                    <input
                      id="prod-stock"
                      type="number"
                      min="0"
                      required
                      value={stock}
                      onChange={(e) => setStock(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>
                )}
                <div className={editingProduct ? 'col-span-2' : ''}>
                  <label htmlFor="prod-min" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Estoque Mínimo (Alerta)
                  </label>
                  <input
                    id="prod-min"
                    type="number"
                    min="0"
                    required
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              {editingProduct && (
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  Produto ativo no catálogo de revenda
                </label>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
                >
                  {submitting ? 'Salvando...' : editingProduct ? 'Salvar Alterações' : 'Cadastrar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {statusModalProduct && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-5">
              <h2 className="text-base font-semibold text-slate-900">
                {statusModalProduct.active ? 'Inativar produto?' : 'Ativar produto?'}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {statusModalProduct.active
                  ? `O produto "${statusModalProduct.name}" sairá do catálogo ativo, mas continuará disponível no histórico.`
                  : `O produto "${statusModalProduct.name}" voltará ao catálogo ativo.`}
              </p>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button type="button" onClick={() => setStatusModalProduct(null)} disabled={submitting} className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg">
                Cancelar
              </button>
              <button type="button" onClick={() => handleToggleProductActive(statusModalProduct)} disabled={submitting} className="px-4 py-2 text-xs font-medium text-white bg-slate-700 hover:bg-slate-800 disabled:opacity-60 rounded-lg">
                {submitting ? 'Processando...' : statusModalProduct.active ? 'Inativar produto' : 'Ativar produto'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
