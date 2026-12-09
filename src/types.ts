export type UserRole = 'admin' | 'gerente' | 'operador' | 'visualizador';

export interface Permissions {
  viewDashboard: boolean;
  viewProducts: boolean;
  manageProducts: boolean;
  stockEntry: boolean;
  stockWriteOff: boolean;
  viewReports: boolean;
  manageUsers: boolean;
  viewAuditLogs: boolean;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions: Permissions;
  active: boolean;
  isPrimaryAdmin: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  costPrice: number;
  salePrice: number;
  stock: number;
  minStock: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCategory {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType = 'VENDA' | 'ENTRADA' | 'PERDA' | 'AJUSTE';

export interface StockMovement {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productCategory: string;
  type: StockMovementType;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  totalRevenue: number;
  totalCost: number;
  profit: number;
  channelOrReason: string;
  customerName: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export type AuditAction =
  | 'AUTH_BOOTSTRAP'
  | 'AUTH_LOGIN'
  | 'AUTH_LOGIN_FAILED'
  | 'AUTH_LOGOUT'
  | 'USER_CREATE'
  | 'USER_UPDATE_PERMISSIONS'
  | 'USER_TOGGLE_STATUS'
  | 'USER_RESET_PASSWORD'
  | 'PRODUCT_CREATE'
  | 'PRODUCT_UPDATE'
  | 'PRODUCT_TOGGLE_STATUS'
  | 'STOCK_ENTRY'
  | 'STOCK_WRITEOFF_SALE'
  | 'STOCK_WRITEOFF_ADJUST';

export type AuditEntityType = 'auth' | 'user' | 'product' | 'stock';

export interface AuditLog {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  entityLabel: string;
  summary: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface MonthlySeriesPoint {
  month: string;
  label: string;
  revenue: number;
  cost: number;
  profit: number;
  unitsSold: number;
}

export interface MonthlyProductProfitRow {
  productId: string;
  sku: string;
  name: string;
  category: string;
  currentStock: number;
  minStock: number;
  unitsSold: number;
  grossRevenue: number;
  totalCost: number;
  netProfit: number;
  marginPercent: number;
  profitSharePercent: number;
}

export interface DashboardPayload {
  selectedMonth: string;
  availableMonths: string[];
  canViewFinancials: boolean;
  kpis: {
    activeProducts: number;
    totalStockUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    monthlyUnitsSold: number;
    monthlyRevenue: number | null;
    monthlyCost: number | null;
    monthlyProfit: number | null;
    monthlyMarginPercent: number | null;
  };
  monthlySeries: MonthlySeriesPoint[];
  topProducts: MonthlyProductProfitRow[];
  lowStockProducts: Product[];
  recentMovements: StockMovement[];
}

export interface MonthlyProfitReportPayload {
  month: string;
  availableMonths: string[];
  summary: {
    totalUnitsSold: number;
    totalRevenue: number;
    totalCost: number;
    totalProfit: number;
    averageMarginPercent: number;
  };
  rows: MonthlyProductProfitRow[];
  sales: StockMovement[];
}

export const ROLE_PRESETS: Record<UserRole, { label: string; description: string; permissions: Permissions }> = {
  admin: {
    label: 'Administrador',
    description: 'Acesso total ao sistema, usuários, permissões, lucros e auditoria.',
    permissions: {
      viewDashboard: true,
      viewProducts: true,
      manageProducts: true,
      stockEntry: true,
      stockWriteOff: true,
      viewReports: true,
      manageUsers: true,
      viewAuditLogs: true,
    },
  },
  gerente: {
    label: 'Gerente de Operações',
    description: 'Gerencia catálogo, entradas, baixas e visualiza relatórios de lucro.',
    permissions: {
      viewDashboard: true,
      viewProducts: true,
      manageProducts: true,
      stockEntry: true,
      stockWriteOff: true,
      viewReports: true,
      manageUsers: false,
      viewAuditLogs: true,
    },
  },
  operador: {
    label: 'Operador de Estoque / Revenda',
    description: 'Registra baixas de venda, ajustes e reposições de estoque sem acesso a lucros.',
    permissions: {
      viewDashboard: true,
      viewProducts: true,
      manageProducts: false,
      stockEntry: true,
      stockWriteOff: true,
      viewReports: false,
      manageUsers: false,
      viewAuditLogs: false,
    },
  },
  visualizador: {
    label: 'Consultor / Visualização',
    description: 'Consulta catálogo e indicadores operacionais em modo somente leitura.',
    permissions: {
      viewDashboard: true,
      viewProducts: true,
      manageProducts: false,
      stockEntry: false,
      stockWriteOff: false,
      viewReports: false,
      manageUsers: false,
      viewAuditLogs: false,
    },
  },
};

export const PERMISSION_LABELS: { key: keyof Permissions; label: string; description: string }[] = [
  {
    key: 'viewDashboard',
    label: 'Visualizar Dashboard',
    description: 'Acesso ao painel inicial com visão operacional e alertas.',
  },
  {
    key: 'viewProducts',
    label: 'Visualizar Produtos',
    description: 'Consultar catálogo de revenda e níveis atuais de estoque.',
  },
  {
    key: 'manageProducts',
    label: 'Cadastrar e Editar Produtos',
    description: 'Criar novos itens, alterar preços, custos e estoque mínimo.',
  },
  {
    key: 'stockEntry',
    label: 'Entrada / Reposição de Estoque',
    description: 'Lançar entradas de mercadoria e reposições de lote.',
  },
  {
    key: 'stockWriteOff',
    label: 'Baixa de Estoque & Vendas',
    description: 'Registrar saídas por revenda, perdas ou ajustes de inventário.',
  },
  {
    key: 'viewReports',
    label: 'Relatórios & Lucro Mensal',
    description: 'Visualizar lucro líquido mensal por produto, CMV e exportar CSV.',
  },
  {
    key: 'manageUsers',
    label: 'Gerenciar Usuários & Permissões',
    description: 'Criar usuários, ativar/desativar contas e definir permissões.',
  },
  {
    key: 'viewAuditLogs',
    label: 'Logs de Auditoria',
    description: 'Rastrear histórico completo de alterações realizadas no sistema.',
  },
];
