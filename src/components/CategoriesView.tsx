import { useEffect, useState, type FormEvent } from 'react';
import { Check, Edit3, Plus, Search, Tags, Trash2, X, XCircle } from 'lucide-react';
import { apiFetch, ApiError, formatDateTime } from '../lib/api';
import type { ProductCategory, PublicUser } from '../types';

interface CategoriesViewProps {
  currentUser: PublicUser;
  onCategoryAdded: () => void;
}

export function CategoriesView({ currentUser, onCategoryAdded }: CategoriesViewProps) {
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ProductCategory | null>(null);
  const [editingName, setEditingName] = useState('');

  const canManage = currentUser.permissions.manageProducts;

  async function loadCategories() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ categories: ProductCategory[] }>('/api/categories');
      setCategories(res.categories);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar categorias.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCategories();
  }, []);

  async function handleAddCategory(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Informe o nome da categoria.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() }),
      });
      setName('');
      await loadCategories();
      onCategoryAdded();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao adicionar categoria.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEditCategory(categoryId: string) {
    if (!editingName.trim()) {
      setError('Informe o nome da categoria.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/categories/${categoryId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editingName.trim() }),
      });
      setEditingCategory(null);
      setEditingName('');
      await loadCategories();
      onCategoryAdded();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao editar categoria.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteCategory(category: ProductCategory) {
    const confirmed = window.confirm(
      `Excluir a categoria "${category.name}"? Produtos vinculados serão enviados para "Sem categoria".`
    );
    if (!confirmed) return;

    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/categories/${category.id}`, { method: 'DELETE' });
      await loadCategories();
      onCategoryAdded();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao excluir categoria.');
    } finally {
      setSubmitting(false);
    }
  }

  const filtered = categories.filter((category) =>
    category.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Categorias</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Organize o catálogo e reutilize categorias nos produtos.
        </p>
      </div>

      {canManage && (
        <form
          onSubmit={handleAddCategory}
          className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3"
        >
          <div className="flex-1">
            <label htmlFor="category-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Nova categoria
            </label>
            <input
              id="category-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex.: Acessórios"
              maxLength={80}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="sm:self-end inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
          >
            <Plus className="h-4 w-4" />
            {submitting ? 'Adicionando...' : 'Adicionar categoria'}
          </button>
        </form>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <div className="relative max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar categoria..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando categorias...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhuma categoria encontrada.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((category) => (
              <div
                key={category.id}
                className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <Tags className="h-4 w-4" />
                  </span>
                  {editingCategory?.id === category.id ? (
                    <input
                      value={editingName}
                      onChange={(event) => setEditingName(event.target.value)}
                      maxLength={80}
                      autoFocus
                      className="w-full max-w-sm px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                    />
                  ) : (
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{category.name}</p>
                      <p className="text-xs text-slate-500">
                        Criada em {formatDateTime(category.createdAt)}
                      </p>
                    </div>
                  )}
                </div>
                {canManage && (
                  <div className="flex items-center gap-1 shrink-0">
                    {editingCategory?.id === category.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleEditCategory(category.id)}
                          disabled={submitting}
                          aria-label={`Salvar categoria ${category.name}`}
                          className="p-2 text-emerald-700 hover:bg-emerald-50 rounded-lg disabled:opacity-60"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCategory(null);
                            setEditingName('');
                          }}
                          aria-label="Cancelar edição"
                          className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCategory(category);
                            setEditingName(category.name);
                            setError(null);
                          }}
                          aria-label={`Editar categoria ${category.name}`}
                          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(category)}
                          disabled={submitting}
                          aria-label={`Excluir categoria ${category.name}`}
                          className="p-2 text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-60"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
