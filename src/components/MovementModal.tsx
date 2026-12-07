import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch, ApiError, formatBRL } from '../lib/api';
import type { Product, PublicUser, StockMovementType } from '../types';

interface MovementModalProps {
  open: boolean;
  initialType: StockMovementType;
  initialProductId?: string;
  products: Product[];
  currentUser: PublicUser;
  onClose: () => void;
  onSuccess: () => void;
}

const CHANNELS = [
  'Balcão Loja',
  'WhatsApp Revenda',
  'E-commerce',
  'Representante Externo',
  'Marketplace',
];

export function MovementModal({
  open,
  initialType,
  initialProductId,
  products,
  currentUser,
  onClose,
  onSuccess,
}: MovementModalProps) {
  const canEntry = currentUser.permissions.stockEntry;
  const canWriteOff = currentUser.permissions.stockWriteOff;
  const canManageOrReport = currentUser.permissions.manageProducts || currentUser.permissions.viewReports;

  const [type, setType] = useState<StockMovementType>(initialType);
  const [productId, setProductId] = useState<string>(initialProductId || '');
  const [quantity, setQuantity] = useState<string>('1');
  const [channelOrReason, setChannelOrReason] = useState<string>('Balcão Loja');
  const [customerName, setCustomerName] = useState<string>('');
  const [unitPrice, setUnitPrice] = useState<string>('');
  const [unitCost, setUnitCost] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableProducts = products.filter((p) => (type === 'ENTRADA' ? true : p.active));
  const selectedProduct = products.find((p) => p.id === productId) || null;

  useEffect(() => {
    if (!open) return;
    let resolvedType = initialType;
    if (resolvedType === 'ENTRADA' && !canEntry && canWriteOff) resolvedType = 'VENDA';
    if (resolvedType !== 'ENTRADA' && !canWriteOff && canEntry) resolvedType = 'ENTRADA';

    setType(resolvedType);
    const firstProd =
      (initialProductId && products.find((p) => p.id === initialProductId)) ||
      products.find((p) => p.active) ||
      products[0];
    setProductId(firstProd?.id || '');
    setQuantity('1');
    setCustomerName('');
    setChannelOrReason(
      resolvedType === 'VENDA'
        ? 'Balcão Loja'
        : resolvedType === 'ENTRADA'
          ? 'Reposição de Fornecedor'
          : resolvedType === 'PERDA'
            ? 'Produto vencido / avariado'
            : 'Ajuste de inventário físico'
    );
    setUnitPrice(firstProd ? String(firstProd.salePrice) : '');
    setUnitCost(firstProd ? String(firstProd.costPrice) : '');
    setError(null);
  }, [open, initialType, initialProductId, products, canEntry, canWriteOff]);

  useEffect(() => {
    if (!selectedProduct) return;
    setUnitPrice(String(selectedProduct.salePrice));
    setUnitCost(String(selectedProduct.costPrice));
  }, [selectedProduct?.id]);

  if (!open) return null;

  const qtyNum = Number(quantity);
  const priceNum = Number(unitPrice);
  const costNum = Number(unitCost);
  const isQtyValid = Number.isInteger(qtyNum) && qtyNum > 0;
  const estimatedRevenue =
    type === 'VENDA' && isQtyValid && Number.isFinite(priceNum) ? priceNum * qtyNum : 0;
  const estimatedProfit =
    type === 'VENDA' && isQtyValid && Number.isFinite(priceNum) && selectedProduct && canManageOrReport
      ? (priceNum - selectedProduct.costPrice) * qtyNum
      : 0;

  function handleTypeChange(next: StockMovementType) {
    setType(next);
    setError(null);
    if (next === 'VENDA') setChannelOrReason('Balcão Loja');
    else if (next === 'ENTRADA') setChannelOrReason('Reposição de Fornecedor');
    else if (next === 'PERDA') setChannelOrReason('Produto avariado / vencido');
    else setChannelOrReason('Divergência de inventário');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selectedProduct) {
      setError('Selecione um produto.');
      return;
    }
    if (!isQtyValid) {
      setError('Informe uma quantidade inteira maior que zero.');
      return;
    }
    if (type !== 'ENTRADA' && qtyNum > selectedProduct.stock) {
      setError(`Quantidade superior ao estoque disponível (${selectedProduct.stock} ${selectedProduct.unit}).`);
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        productId: selectedProduct.id,
        type,
        quantity: qtyNum,
        channelOrReason: channelOrReason.trim(),
        customerName: customerName.trim(),
      };
      if (type === 'VENDA' && canManageOrReport && Number.isFinite(priceNum) && priceNum > 0) {
        payload.unitPrice = priceNum;
      }
      if (type === 'ENTRADA' && currentUser.permissions.manageProducts && Number.isFinite(costNum) && costNum >= 0) {
        payload.unitCost = costNum;
      }

      await apiFetch('/api/movements', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao registrar movimentação.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {type === 'ENTRADA' ? 'Registrar Entrada de Estoque' : 'Registrar Baixa de Estoque'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atualiza o saldo imediatamente e grava o registro na auditoria.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Tipo de Operação</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {canWriteOff && (
                <button
                  type="button"
                  onClick={() => handleTypeChange('VENDA')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    type === 'VENDA' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Venda Revenda
                </button>
              )}
              {canEntry && (
                <button
                  type="button"
                  onClick={() => handleTypeChange('ENTRADA')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    type === 'ENTRADA' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Entrada
                </button>
              )}
              {canWriteOff && (
                <button
                  type="button"
                  onClick={() => handleTypeChange('PERDA')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    type === 'PERDA' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Perda
                </button>
              )}
              {canWriteOff && (
                <button
                  type="button"
                  onClick={() => handleTypeChange('AJUSTE')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    type === 'AJUSTE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ajuste
                </button>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="mov-product" className="block text-xs font-medium text-slate-700 mb-1.5">
              Produto
            </label>
            <select
              id="mov-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            >
              {availableProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} · {p.name} (Saldo: {p.stock} {p.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="mov-qty" className="block text-xs font-medium text-slate-700 mb-1.5">
                Quantidade ({selectedProduct?.unit || 'Un'})
              </label>
              <input
                id="mov-qty"
                type="number"
                min={1}
                max={type === 'ENTRADA' ? 100000 : Math.max(1, selectedProduct?.stock ?? 1)}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
              {selectedProduct && (
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  Saldo atual: {selectedProduct.stock} · Mínimo: {selectedProduct.minStock}
                </p>
              )}
            </div>

            {type === 'VENDA' && (
              <div>
                <label htmlFor="mov-price" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Preço Unit. Revenda (R$)
                </label>
                <input
                  id="mov-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  disabled={!canManageOrReport}
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white disabled:bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>
            )}

            {type === 'ENTRADA' && currentUser.permissions.manageProducts && (
              <div>
                <label htmlFor="mov-cost" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Custo Unitário (R$)
                </label>
                <input
                  id="mov-cost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>
            )}
          </div>

          {type === 'VENDA' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mov-channel" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Canal de Revenda
                </label>
                <select
                  id="mov-channel"
                  value={channelOrReason}
                  onChange={(e) => setChannelOrReason(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                >
                  {CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mov-customer" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Cliente / Parceiro (opcional)
                </label>
                <input
                  id="mov-customer"
                  type="text"
                  maxLength={120}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ex.: Academia Corpo Ativo"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="mov-reason" className="block text-xs font-medium text-slate-700 mb-1.5">
                {type === 'ENTRADA' ? 'Fornecedor / Nota / Lote' : 'Motivo da Baixa'}
              </label>
              <input
                id="mov-reason"
                type="text"
                required
                maxLength={120}
                value={channelOrReason}
                onChange={(e) => setChannelOrReason(e.target.value)}
                placeholder={
                  type === 'ENTRADA' ? 'Ex.: Fornecedor LabNutri Lote #410' : 'Descreva o motivo'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
          )}

          {type === 'VENDA' && selectedProduct && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
              <div>
                <span className="text-slate-500">Valor total da venda</span>
                <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                  {formatBRL(estimatedRevenue)}
                </p>
              </div>
              {canManageOrReport && (
                <div className="text-right">
                  <span className="text-slate-500">Lucro líquido estimado</span>
                  <p className="text-sm font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
                    {formatBRL(estimatedProfit)}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedProduct}
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting
                ? 'Salvando...'
                : type === 'ENTRADA'
                  ? 'Confirmar Entrada'
                  : 'Confirmar Baixa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
