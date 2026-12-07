-- Sem políticas, o RLS bloqueia o acesso pela API pública do Supabase (publishable key).
-- O servidor conecta como dono das tabelas e não é afetado.
ALTER TABLE "SystemMeta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Product" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StockMovement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RefreshSession" ENABLE ROW LEVEL SECURITY;
