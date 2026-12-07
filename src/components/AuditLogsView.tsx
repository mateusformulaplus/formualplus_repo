import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { apiFetch, ApiError, formatDateTime } from '../lib/api';
import type { AuditLog } from '../types';

interface AuditLogsViewProps {
  refreshTrigger: number;
}

const ACTION_LABELS: Record<string, string> = {
  AUTH_BOOTSTRAP: 'Setup Administrador',
  AUTH_LOGIN: 'Login Realizado',
  AUTH_LOGIN_FAILED: 'Falha de Login',
  AUTH_LOGOUT: 'Logout',
  USER_CREATE: 'Usuário Criado',
  USER_UPDATE_PERMISSIONS: 'Permissões Alteradas',
  USER_TOGGLE_STATUS: 'Status de Usuário',
  USER_RESET_PASSWORD: 'Senha Redefinida',
  PRODUCT_CREATE: 'Produto Criado',
  PRODUCT_UPDATE: 'Produto Editado',
  PRODUCT_TOGGLE_STATUS: 'Status de Produto',
  STOCK_ENTRY: 'Entrada de Estoque',
  STOCK_WRITEOFF_SALE: 'Baixa por Revenda',
  STOCK_WRITEOFF_ADJUST: 'Baixa / Ajuste',
};

const ENTITY_LABELS: Record<string, string> = {
  stock: 'Estoque',
  product: 'Produtos',
  user: 'Usuários',
  auth: 'Autenticação',
};

export function AuditLogsView({ refreshTrigger }: AuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [actors, setActors] = useState<{ id: string; name: string }[]>([]);
  const [entityType, setEntityType] = useState<string>('ALL');
  const [actorId, setActorId] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadLogs() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (entityType !== 'ALL') params.set('entityType', entityType);
      if (actorId !== 'ALL') params.set('actorId', actorId);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiFetch<{
        logs: AuditLog[];
        totalCount: number;
        actors: { id: string; name: string }[];
      }>(`/api/audit-logs?${params.toString()}`);

      setLogs(res.logs);
      setActors(res.actors);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar logs de auditoria.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, [entityType, actorId, search, refreshTrigger]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Logs de Auditoria
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Rastreabilidade completa de cadastros, alterações de preço, baixas de estoque, permissões e acessos.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar Logs
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'Todos' },
              { id: 'stock', label: 'Estoque' },
              { id: 'product', label: 'Produtos' },
              { id: 'user', label: 'Usuários' },
              { id: 'auth', label: 'Autenticação' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setEntityType(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                entityType === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <select
            aria-label="Filtrar por usuário"
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
          >
            <option value="ALL">Todos os usuários</option>
            {actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <div className="relative min-w-[220px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar descrição ou entidade..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando registros...</div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Nenhum evento de auditoria encontrado para os filtros aplicados.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => {
              const hasDiff = Boolean(log.before || log.after);
              const isExpanded = expandedId === log.id;
              return (
                <div key={log.id} className="hover:bg-slate-50/70 transition-colors">
                  <div className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono tabular-nums text-slate-700">
                          {formatDateTime(log.timestamp)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-900">
                          {ACTION_LABELS[log.action] || log.action}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ENTITY_LABELS[log.entityType] || log.entityType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-600">{log.entityLabel}</span>
                      </div>
                      <p className="text-sm text-slate-800 mt-1">{log.summary}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Responsável: <span className="font-medium text-slate-700">{log.actorName}</span> ({log.actorEmail})
                      </p>
                    </div>

                    {hasDiff && (
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : log.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap self-start md:self-center shrink-0"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" />
                            Ocultar detalhes
                          </>
                        ) : (
                          <>
                            <ChevronRight className="h-3.5 w-3.5" />
                            Ver alterações
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {isExpanded && hasDiff && (
                    <div className="px-5 pb-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                        <p className="text-[11px] font-medium text-slate-500 mb-1.5">Estado Anterior</p>
                        <pre className="text-xs font-mono text-slate-700 overflow-x-auto whitespace-pre-wrap">
                          {log.before ? JSON.stringify(log.before, null, 2) : '— (Novo registro)'}
                        </pre>
                      </div>
                      <div className="bg-emerald-50/40 border border-emerald-200 rounded-lg p-3">
                        <p className="text-[11px] font-medium text-emerald-800 mb-1.5">Novo Estado</p>
                        <pre className="text-xs font-mono text-slate-800 overflow-x-auto whitespace-pre-wrap">
                          {log.after ? JSON.stringify(log.after, null, 2) : '—'}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
