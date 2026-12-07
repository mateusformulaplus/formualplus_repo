import crypto from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type AuditLog as PrismaAuditLog, type Prisma, type Product as PrismaProduct, type StockMovement as PrismaStockMovement, type User as PrismaUser } from '../generated/prisma/client';
import type {
  AuditAction,
  AuditEntityType,
  AuditLog,
  Permissions,
  Product,
  PublicUser,
  StockMovement,
  StockMovementType,
  UserRole,
} from '../src/types.ts';

if (!/^postgres(ql)?:/.test(process.env.DATABASE_URL ?? '')) {
  throw new Error('DATABASE_URL deve ser uma URL postgresql:// (veja .env.example).');
}

const globalForPrisma = globalThis as unknown as {
  __prismaClient?: PrismaClient;
};

export const prisma: PrismaClient =
  globalForPrisma.__prismaClient ||
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      // Criptografa a conexão. O Supabase usa uma CA própria, por isso o certificado não é validado.
      ssl: { rejectUnauthorized: false },
    }),
    // O banco é remoto: os padrões (2s/5s) são curtos para transações com várias consultas.
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
    log: ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__prismaClient = prisma;
}

export type DbClient = PrismaClient | Prisma.TransactionClient;

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { hash: derived, salt: usedSalt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  if (!expectedHash || !salt) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function toPublicUser(user: PrismaUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role as UserRole,
    permissions: {
      viewDashboard: user.permViewDashboard,
      viewProducts: user.permViewProducts,
      manageProducts: user.permManageProducts,
      stockEntry: user.permStockEntry,
      stockWriteOff: user.permStockWriteOff,
      viewReports: user.permViewReports,
      manageUsers: user.permManageUsers,
      viewAuditLogs: user.permViewAuditLogs,
    },
    active: user.active,
    isPrimaryAdmin: user.isPrimaryAdmin,
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
  };
}

export function toPrismaPermissionFields(perms: Permissions) {
  return {
    permViewDashboard: perms.viewDashboard,
    permViewProducts: perms.viewProducts,
    permManageProducts: perms.manageProducts,
    permStockEntry: perms.stockEntry,
    permStockWriteOff: perms.stockWriteOff,
    permViewReports: perms.viewReports,
    permManageUsers: perms.manageUsers,
    permViewAuditLogs: perms.viewAuditLogs,
  };
}

export function toProductDto(p: PrismaProduct): Product {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    unit: p.unit,
    costPrice: p.costPrice,
    salePrice: p.salePrice,
    stock: p.stock,
    minStock: p.minStock,
    active: p.active,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function toMovementDto(m: PrismaStockMovement): StockMovement {
  return {
    id: m.id,
    productId: m.productId,
    productSku: m.productSku,
    productName: m.productName,
    productCategory: m.productCategory,
    type: m.type as StockMovementType,
    quantity: m.quantity,
    unitCost: m.unitCost,
    unitPrice: m.unitPrice,
    totalRevenue: m.totalRevenue,
    totalCost: m.totalCost,
    profit: m.profit,
    channelOrReason: m.channelOrReason,
    customerName: m.customerName,
    actorId: m.actorId,
    actorName: m.actorName,
    createdAt: m.createdAt.toISOString(),
  };
}

function safeParseJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function toAuditLogDto(a: PrismaAuditLog): AuditLog {
  return {
    id: a.id,
    timestamp: a.timestamp.toISOString(),
    actorId: a.actorId,
    actorName: a.actorName,
    actorEmail: a.actorEmail,
    action: a.action as AuditAction,
    entityType: a.entityType as AuditEntityType,
    entityId: a.entityId,
    entityLabel: a.entityLabel,
    summary: a.summary,
    before: safeParseJson(a.beforeJson),
    after: safeParseJson(a.afterJson),
  };
}

export function normalizePermissions(role: UserRole, raw?: Partial<Permissions> | null): Permissions {
  const defaults: Record<UserRole, Permissions> = {
    admin: {
      viewDashboard: true,
      viewProducts: true,
      manageProducts: true,
      stockEntry: true,
      stockWriteOff: true,
      viewReports: true,
      manageUsers: true,
      viewAuditLogs: true,
    },
    gerente: {
      viewDashboard: true,
      viewProducts: true,
      manageProducts: true,
      stockEntry: true,
      stockWriteOff: true,
      viewReports: true,
      manageUsers: false,
      viewAuditLogs: true,
    },
    operador: {
      viewDashboard: true,
      viewProducts: true,
      manageProducts: false,
      stockEntry: true,
      stockWriteOff: true,
      viewReports: false,
      manageUsers: false,
      viewAuditLogs: false,
    },
    visualizador: {
      viewDashboard: true,
      viewProducts: true,
      manageProducts: false,
      stockEntry: false,
      stockWriteOff: false,
      viewReports: false,
      manageUsers: false,
      viewAuditLogs: false,
    },
  };

  const base = defaults[role] ?? defaults.operador;
  if (!raw) return { ...base };
  return {
    viewDashboard: typeof raw.viewDashboard === 'boolean' ? raw.viewDashboard : base.viewDashboard,
    viewProducts: typeof raw.viewProducts === 'boolean' ? raw.viewProducts : base.viewProducts,
    manageProducts: typeof raw.manageProducts === 'boolean' ? raw.manageProducts : base.manageProducts,
    stockEntry: typeof raw.stockEntry === 'boolean' ? raw.stockEntry : base.stockEntry,
    stockWriteOff: typeof raw.stockWriteOff === 'boolean' ? raw.stockWriteOff : base.stockWriteOff,
    viewReports: typeof raw.viewReports === 'boolean' ? raw.viewReports : base.viewReports,
    manageUsers: typeof raw.manageUsers === 'boolean' ? raw.manageUsers : base.manageUsers,
    viewAuditLogs: typeof raw.viewAuditLogs === 'boolean' ? raw.viewAuditLogs : base.viewAuditLogs,
  };
}

export async function appendAuditLog(
  db: DbClient,
  params: {
    actorId: string;
    actorName: string;
    actorEmail: string;
    action: AuditAction;
    entityType: AuditEntityType;
    entityId: string;
    entityLabel: string;
    summary: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  }
): Promise<void> {
  await db.auditLog.create({
    data: {
      id: createId('aud'),
      timestamp: new Date(),
      actorId: params.actorId,
      actorName: params.actorName,
      actorEmail: params.actorEmail,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      entityLabel: params.entityLabel,
      summary: params.summary,
      beforeJson: params.before ? JSON.stringify(params.before) : null,
      afterJson: params.after ? JSON.stringify(params.after) : null,
    },
  });
}

