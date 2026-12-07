import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Edit3, Shield, UserPlus, X, XCircle } from 'lucide-react';
import { apiFetch, ApiError, formatDateTime } from '../lib/api';
import {
  PERMISSION_LABELS,
  ROLE_PRESETS,
  type Permissions,
  type PublicUser,
  type UserRole,
} from '../types';

interface UsersViewProps {
  currentUser: PublicUser;
  onUserUpdated: () => void;
}

export function UsersView({ currentUser, onUserUpdated }: UsersViewProps) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PublicUser | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('operador');
  const [permissions, setPermissions] = useState<Permissions>({ ...ROLE_PRESETS.operador.permissions });
  const [active, setActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ users: PublicUser[] }>('/api/users');
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar usuários.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  function openCreateModal() {
    setEditingUser(null);
    setName('');
    setEmail('');
    setPassword('');
    setRole('operador');
    setPermissions({ ...ROLE_PRESETS.operador.permissions });
    setActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(u: PublicUser) {
    setEditingUser(u);
    setName(u.name);
    setEmail(u.email);
    setPassword('');
    setRole(u.role);
    setPermissions({ ...u.permissions });
    setActive(u.active);
    setFormError(null);
    setModalOpen(true);
  }

  function handleRolePresetChange(nextRole: UserRole) {
    setRole(nextRole);
    setPermissions({ ...ROLE_PRESETS[nextRole].permissions });
  }

  function togglePermission(key: keyof Permissions) {
    setPermissions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

  async function handleSaveUser(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      if (editingUser) {
        const body: Record<string, unknown> = {
          name: name.trim(),
          role,
          permissions,
          active,
        };
        if (password.length > 0) {
          body.newPassword = password;
        }
        await apiFetch(`/api/users/${editingUser.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
            role,
            permissions,
          }),
        });
      }
      setModalOpen(false);
      await loadUsers();
      onUserUpdated();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Erro ao salvar usuário.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickToggleStatus(u: PublicUser) {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !u.active }),
      });
      await loadUsers();
      onUserUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível alterar status.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Usuários & Permissões de Acesso
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Crie contas para sua equipe e defina exatamente quais módulos e dados cada colaborador pode acessar.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          Novo Usuário
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading && users.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando usuários...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-4">Colaborador</th>
                  <th className="py-3 px-3">Perfil</th>
                  <th className="py-3 px-3">Permissões Ativas</th>
                  <th className="py-3 px-3">Situação</th>
                  <th className="py-3 px-3">Último Acesso</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {users.map((u) => {
                  const activePermsCount = Object.values(u.permissions).filter(Boolean).length;
                  const totalPerms = PERMISSION_LABELS.length;
                  const isSelf = u.id === currentUser.id;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">
                          {u.name}
                          {isSelf && (
                            <span className="text-xs font-normal text-slate-500 ml-1.5">(Você)</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 px-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Shield className="h-3.5 w-3.5 text-sky-700" />
                          {ROLE_PRESETS[u.role]?.label ?? u.role}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600">
                        {activePermsCount} de {totalPerms} módulos
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {u.active ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Ativo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                            <XCircle className="h-3.5 w-3.5 text-slate-400" />
                            Inativo
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                          >
                            <Edit3 className="h-3 w-3" />
                            Permissões
                          </button>
                          {!isSelf && !u.isPrimaryAdmin && (
                            <button
                              type="button"
                              onClick={() => handleQuickToggleStatus(u)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                                u.active
                                  ? 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100'
                                  : 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {u.active ? 'Desativar' : 'Reativar'}
                            </button>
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

      {/* Create / Edit User & Permissions Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {editingUser ? `Gerenciar Acesso — ${editingUser.name}` : 'Criar Novo Usuário'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Todas as alterações de perfil e permissões são registradas nos logs de auditoria.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-5 overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="usr-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nome completo
                  </label>
                  <input
                    id="usr-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Lucas Ferreira"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                <div>
                  <label htmlFor="usr-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    E-mail
                  </label>
                  <input
                    id="usr-email"
                    type="email"
                    required
                    disabled={Boolean(editingUser)}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="lucas@formulaplus.com.br"
                    className="w-full px-3 py-2 text-sm bg-white disabled:bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="usr-pass" className="block text-xs font-medium text-slate-700 mb-1.5">
                    {editingUser ? 'Nova senha (deixe vazio para manter)' : 'Senha inicial (mín. 8 caracteres)'}
                  </label>
                  <input
                    id="usr-pass"
                    type="password"
                    required={!editingUser}
                    minLength={editingUser ? 0 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>

                <div>
                  <label htmlFor="usr-role" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Perfil Base (Predefinição)
                  </label>
                  <select
                    id="usr-role"
                    value={role}
                    onChange={(e) => handleRolePresetChange(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  >
                    {(Object.keys(ROLE_PRESETS) as UserRole[]).map((rKey) => (
                      <option key={rKey} value={rKey}>
                        {ROLE_PRESETS[rKey].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-700">
                    Permissões Granulares de Acesso
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {ROLE_PRESETS[role]?.description}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                  {PERMISSION_LABELS.map((item) => {
                    const isSelfLock =
                      editingUser?.id === currentUser.id && item.key === 'manageUsers';
                    return (
                      <label
                        key={item.key}
                        className={`flex items-start gap-2.5 p-2 rounded-md border border-slate-200 bg-white ${
                          isSelfLock ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={permissions[item.key]}
                          disabled={isSelfLock}
                          onChange={() => togglePermission(item.key)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900">{item.label}</p>
                          <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                            {item.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {editingUser && editingUser.id !== currentUser.id && !editingUser.isPrimaryAdmin && (
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  Conta ativa (permitir acesso ao sistema)
                </label>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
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
                  {submitting
                    ? 'Salvando...'
                    : editingUser
                      ? 'Salvar Permissões'
                      : 'Criar Usuário'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
