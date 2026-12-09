import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import middie from '@fastify/middie';
import fastifyStatic from '@fastify/static';
import type {
  DashboardPayload,
  MonthlyProductProfitRow,
  MonthlyProfitReportPayload,
  MonthlySeriesPoint,
  Permissions,
  Product,
  PublicUser,
  StockMovement,
  StockMovementType,
  UserRole,
} from './src/types.ts';
import {
  appendAuditLog,
  createId,
  hashPassword,
  normalizePermissions,
  prisma,
  toAuditLogDto,
  toMovementDto,
  toPrismaPermissionFields,
  toProductDto,
  toPublicUser,
  verifyPassword,
} from './server/db.ts';

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: PublicUser | null;
  }
}

const PORT = Number(process.env.PORT || 3000);
const ACCESS_TOKEN_TTL_MS = 1000 * 60 * 15;
const REFRESH_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const allowedOrigins = new Set(
  [
    'https://formulaplusreven.vercel.app',
    process.env.APP_URL,
    ...(process.env.CORS_ORIGINS || '').split(','),
  ]
    .map((origin) => origin?.trim())
    .filter((origin): origin is string => Boolean(origin))
    .map((origin) => new URL(origin).origin)
);
if (process.env.NODE_ENV !== 'production') {
  allowedOrigins.add('http://localhost:5173');
  allowedOrigins.add('http://127.0.0.1:5173');
}
const SESSION_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  uid: string;
  exp: number;
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function signToken(uid: string): string {
  const payload: TokenPayload = { uid, exp: Date.now() + ACCESS_TOKEN_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!decoded.uid || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getRefreshToken(request: FastifyRequest): string | null {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return null;
  const match = cookieHeader
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith('refresh_token='));
  if (!match) return null;
  return decodeURIComponent(match.slice('refresh_token='.length)) || null;
}

function setRefreshCookie(reply: FastifyReply, token: string): void {
  const maxAge = Math.floor(REFRESH_TOKEN_TTL_MS / 1000);
  const parts = [
    `refresh_token=${encodeURIComponent(token)}`,
    `Max-Age=${maxAge}`,
    'Path=/api/auth',
    'HttpOnly',
    `SameSite=${process.env.NODE_ENV === 'production' ? 'None' : 'Strict'}`,
  ];
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  reply.header('set-cookie', parts.join('; '));
}

function clearRefreshCookie(reply: FastifyReply): void {
  reply.header(
    'set-cookie',
    `refresh_token=; Max-Age=0; Path=/api/auth; HttpOnly; SameSite=${process.env.NODE_ENV === 'production' ? 'None; Secure' : 'Strict'}`
  );
}

async function createRefreshSession(userId: string): Promise<string> {
  await prisma.refreshSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  const rawToken = crypto.randomBytes(48).toString('base64url');
  await prisma.refreshSession.create({
    data: {
      id: createId('rfs'),
      tokenHash: hashRefreshToken(rawToken),
      userId,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    },
  });
  return rawToken;
}

function isValidEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length >= 5 && trimmed.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function parseMonthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

function currentMonthKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const name = names[(month - 1) % 12] || monthStr;
  return `${name}/${String(year).slice(-2)}`;
}

function getAvailableMonths(movements: StockMovement[]): string[] {
  const set = new Set<string>();
  const now = new Date();
  for (let i = 0; i < 6; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    set.add(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  for (const m of movements) {
    if (m.createdAt && m.createdAt.length >= 7) {
      set.add(parseMonthKey(m.createdAt));
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

function buildMonthlyProductRows(
  products: Product[],
  movements: StockMovement[],
  monthKey: string
): MonthlyProductProfitRow[] {
  const salesInMonth = movements.filter(
    (m) => m.type === 'VENDA' && (monthKey === 'ALL' || parseMonthKey(m.createdAt) === monthKey)
  );

  const byProduct = new Map<
    string,
    { unitsSold: number; grossRevenue: number; totalCost: number; netProfit: number }
  >();

  for (const sale of salesInMonth) {
    const prev = byProduct.get(sale.productId) || {
      unitsSold: 0,
      grossRevenue: 0,
      totalCost: 0,
      netProfit: 0,
    };
    prev.unitsSold += sale.quantity;
    prev.grossRevenue = Number((prev.grossRevenue + sale.totalRevenue).toFixed(2));
    prev.totalCost = Number((prev.totalCost + sale.totalCost).toFixed(2));
    prev.netProfit = Number((prev.netProfit + sale.profit).toFixed(2));
    byProduct.set(sale.productId, prev);
  }

  const totalPositiveProfit = Array.from(byProduct.values()).reduce(
    (acc, item) => acc + Math.max(0, item.netProfit),
    0
  );

  const rows: MonthlyProductProfitRow[] = products.map((p) => {
    const agg = byProduct.get(p.id) || {
      unitsSold: 0,
      grossRevenue: 0,
      totalCost: 0,
      netProfit: 0,
    };
    const marginPercent =
      agg.grossRevenue > 0 ? Number(((agg.netProfit / agg.grossRevenue) * 100).toFixed(1)) : 0;
    const profitSharePercent =
      totalPositiveProfit > 0 && agg.netProfit > 0
        ? Number(((agg.netProfit / totalPositiveProfit) * 100).toFixed(1))
        : 0;

    return {
      productId: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      currentStock: p.stock,
      minStock: p.minStock,
      unitsSold: agg.unitsSold,
      grossRevenue: agg.grossRevenue,
      totalCost: agg.totalCost,
      netProfit: agg.netProfit,
      marginPercent,
      profitSharePercent,
    };
  });

  rows.sort((a, b) => b.netProfit - a.netProfit || b.unitsSold - a.unitsSold);
  return rows;
}

function maskMovementFinancials(m: StockMovement, canViewFinancials: boolean): StockMovement {
  if (canViewFinancials) return m;
  return {
    ...m,
    unitCost: 0,
    totalCost: 0,
    profit: 0,
  };
}

function maskProductFinancials(p: Product, canViewCost: boolean): Product {
  if (canViewCost) return p;
  return {
    ...p,
    costPrice: 0,
  };
}

async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    await reply.code(401).send({ error: 'Sessão não autenticada.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    await reply.code(401).send({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: payload.uid } });
  if (!user || !user.active) {
    await reply.code(401).send({ error: 'Usuário inativo ou não encontrado.' });
    return;
  }
  request.currentUser = toPublicUser(user);
}

function requireAnyPermission(keys: (keyof Permissions)[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const user = request.currentUser;
    if (!user) {
      await reply.code(401).send({ error: 'Não autenticado.' });
      return;
    }
    const allowed = keys.some((k) => user.permissions[k] === true);
    if (!allowed) {
      await reply.code(403).send({ error: 'Você não possui permissão para executar esta operação.' });
      return;
    }
  };
}

class HttpRouteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function ensureInternalAdmin(): Promise<void> {
  const name = (process.env.INTERNAL_ADMIN_NAME || '').trim();
  const email = (process.env.INTERNAL_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.INTERNAL_ADMIN_PASSWORD || '';

  if (!name || !email || password.length < 8) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    let existing = await tx.user.findUnique({ where: { email } });
    if (!existing) {
      existing = await tx.user.findFirst({ where: { isPrimaryAdmin: true } });
    }
    const permissions = normalizePermissions('admin');

    if (existing) {
      const credentialsMatch = verifyPassword(password, existing.passwordHash, existing.passwordSalt);
      if (
        credentialsMatch &&
        existing.name === name &&
        existing.email === email &&
        existing.role === 'admin' &&
        existing.active &&
        existing.isPrimaryAdmin
      ) {
        return;
      }

      const { hash, salt } = hashPassword(password);
      await tx.user.update({
        where: { id: existing.id },
        data: {
          name,
          email,
          role: 'admin',
          ...toPrismaPermissionFields(permissions),
          active: true,
          isPrimaryAdmin: true,
          passwordHash: hash,
          passwordSalt: salt,
        },
      });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date();
    const admin = await tx.user.create({
      data: {
        id: createId('usr'),
        name,
        email,
        role: 'admin',
        ...toPrismaPermissionFields(permissions),
        active: true,
        isPrimaryAdmin: true,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now,
      },
    });

  });
}

async function startServer() {
  await ensureInternalAdmin();

  const app = Fastify({
    logger: false,
    bodyLimit: 524288,
  });

  app.decorateRequest('currentUser', null);

  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    if (origin && !allowedOrigins.has(origin)) {
      return reply.code(403).send({ error: 'Origem não permitida.' });
    }
    if (origin) {
      reply
        .header('access-control-allow-origin', origin)
        .header('access-control-allow-credentials', 'true')
        .header('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
        .header('access-control-allow-headers', 'Authorization, Content-Type')
        .header('vary', 'Origin');
    }
    if (request.method === 'OPTIONS') {
      return reply.code(204).send();
    }
  });

  // Healthcheck
  app.get('/api/health', async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true };
  });

  // Auth status (safe public info only)
  app.get('/api/auth/status', async () => {
    return { needsBootstrap: false, hasEnvAdminPasscode: false };
  });

  app.post('/api/auth/bootstrap', async (_request, reply) => {
    return reply.code(410).send({
      error: 'Cadastro de contas desativado. Contas são criadas internamente pelo administrador.',
    });
  });

  // Login
  app.post('/api/auth/login', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const emailRaw = body.email;
    const password = typeof body.password === 'string' ? body.password : '';

    if (!isValidEmail(emailRaw) || !password) {
      return reply.code(400).send({ error: 'E-mail e senha são obrigatórios.' });
    }

    const email = emailRaw.trim().toLowerCase();
    const envPasscode = getEnvAdminPasscode();

    try {
      const loggedUser = await prisma.$transaction(async (tx) => {
        const now = new Date();
        const totalUsers = await tx.user.count();

        if (totalUsers === 0 && envPasscode.length > 0) {
          const passBuf = Buffer.from(password, 'utf8');
          const envBuf = Buffer.from(envPasscode, 'utf8');
          const matchesEnv = passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf);
          if (!matchesEnv) {
            throw new HttpRouteError(401, 'Credenciais inválidas.');
          }
          const { hash, salt } = hashPassword(password);
          const adminPerms = normalizePermissions('admin');
          const adminUser = await tx.user.create({
            data: {
              id: createId('usr'),
              name: 'Administrador Fórmula Plus',
              email,
              role: 'admin',
              ...toPrismaPermissionFields(adminPerms),
              active: true,
              isPrimaryAdmin: true,
              passwordHash: hash,
              passwordSalt: salt,
              createdAt: now,
              lastLoginAt: now,
            },
          });

          await appendAuditLog(tx, {
            actorId: adminUser.id,
            actorName: adminUser.name,
            actorEmail: adminUser.email,
            action: 'AUTH_LOGIN',
            entityType: 'auth',
            entityId: adminUser.id,
            entityLabel: adminUser.email,
            summary: 'Primeiro login administrativo via ADMIN_PASSCODE configurado no servidor.',
          });

          return adminUser;
        }

        const user = await tx.user.findUnique({ where: { email } });
        if (!user) {
          await appendAuditLog(tx, {
            actorId: 'unknown',
            actorName: 'Desconhecido',
            actorEmail: email,
            action: 'AUTH_LOGIN_FAILED',
            entityType: 'auth',
            entityId: email,
            entityLabel: email,
            summary: `Tentativa de login falhou para e-mail não cadastrado (${email}).`,
          });
          throw new HttpRouteError(401, 'E-mail ou senha inválidos.');
        }

        if (!user.active) {
          await appendAuditLog(tx, {
            actorId: user.id,
            actorName: user.name,
            actorEmail: user.email,
            action: 'AUTH_LOGIN_FAILED',
            entityType: 'auth',
            entityId: user.id,
            entityLabel: user.email,
            summary: `Tentativa de acesso bloqueada: usuário desativado (${user.email}).`,
          });
          throw new HttpRouteError(403, 'Conta desativada pelo administrador.');
        }

        let authenticated = false;
        if (user.isPrimaryAdmin && envPasscode.length > 0) {
          const passBuf = Buffer.from(password, 'utf8');
          const envBuf = Buffer.from(envPasscode, 'utf8');
          authenticated = passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf);
        } else {
          authenticated = verifyPassword(password, user.passwordHash, user.passwordSalt);
        }

        if (!authenticated) {
          await appendAuditLog(tx, {
            actorId: user.id,
            actorName: user.name,
            actorEmail: user.email,
            action: 'AUTH_LOGIN_FAILED',
            entityType: 'auth',
            entityId: user.id,
            entityLabel: user.email,
            summary: `Senha incorreta informada para ${user.email}.`,
          });
          throw new HttpRouteError(401, 'E-mail ou senha inválidos.');
        }

        const updatedUser = await tx.user.update({
          where: { id: user.id },
          data: { lastLoginAt: now },
        });

        await appendAuditLog(tx, {
          actorId: updatedUser.id,
          actorName: updatedUser.name,
          actorEmail: updatedUser.email,
          action: 'AUTH_LOGIN',
          entityType: 'auth',
          entityId: updatedUser.id,
          entityLabel: updatedUser.email,
          summary: `Login realizado com sucesso (${updatedUser.role}).`,
        });

        return updatedUser;
      });

      const accessToken = signToken(loggedUser.id);
      const refreshToken = await createRefreshSession(loggedUser.id);
      setRefreshCookie(reply, refreshToken);
      return { accessToken, user: toPublicUser(loggedUser) };
    } catch (err) {
      if (err instanceof HttpRouteError) {
        return reply.code(err.status).send({ error: err.message });
      }
      throw err;
    }
  });

  app.post('/api/auth/refresh', async (request, reply) => {
    const refreshToken = getRefreshToken(request);
    if (!refreshToken) {
      clearRefreshCookie(reply);
      return reply.code(401).send({ error: 'Sessão expirada. Faça login novamente.' });
    }

    const tokenHash = hashRefreshToken(refreshToken);
    const session = await prisma.refreshSession.findUnique({ where: { tokenHash } });
    // Token já rotacionado: não apaga o cookie, pois o navegador pode já ter o novo.
    if (session?.revokedAt) {
      return reply.code(401).send({ error: 'Sessão expirada. Faça login novamente.' });
    }
    if (!session || session.expiresAt < new Date()) {
      clearRefreshCookie(reply);
      return reply.code(401).send({ error: 'Sessão expirada. Faça login novamente.' });
    }

    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user || !user.active) {
      await prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      clearRefreshCookie(reply);
      return reply.code(401).send({ error: 'Conta indisponível.' });
    }

    // Revogação condicional: entre requisições simultâneas, só uma rotaciona o token.
    const claimed = await prisma.refreshSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) {
      return reply.code(401).send({ error: 'Sessão expirada. Faça login novamente.' });
    }
    const replacement = await createRefreshSession(user.id);
    setRefreshCookie(reply, replacement);
    return { accessToken: signToken(user.id), user: toPublicUser(user) };
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    return { user: request.currentUser! };
  });

  // Não exige access token: o logout precisa funcionar mesmo depois que ele expira.
  app.post('/api/auth/logout', async (request, reply) => {
    const refreshToken = getRefreshToken(request);
    const session = refreshToken
      ? await prisma.refreshSession.findUnique({ where: { tokenHash: hashRefreshToken(refreshToken) } })
      : null;
    if (session && !session.revokedAt) {
      await prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      const actor = await prisma.user.findUnique({ where: { id: session.userId } });
      if (actor) {
        await appendAuditLog(prisma, {
          actorId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
          action: 'AUTH_LOGOUT',
          entityType: 'auth',
          entityId: actor.id,
          entityLabel: actor.email,
          summary: 'Usuário encerrou a sessão.',
        });
      }
    }
    clearRefreshCookie(reply);
    return { ok: true };
  });

  // Dashboard
  app.get(
    '/api/dashboard',
    {
      preHandler: [
        requireAuth,
        requireAnyPermission(['viewDashboard', 'viewProducts', 'viewReports', 'stockWriteOff', 'stockEntry']),
      ],
    },
    async (request) => {
      const user = request.currentUser!;
      const query = (request.query ?? {}) as Record<string, unknown>;
      const canViewFinancials = user.permissions.viewReports;

      const [rawProducts, rawMovements] = await Promise.all([
        prisma.product.findMany(),
        prisma.stockMovement.findMany({ orderBy: { createdAt: 'desc' } }),
      ]);

      const products = rawProducts.map(toProductDto);
      const movements = rawMovements.map(toMovementDto);

      const availableMonths = getAvailableMonths(movements);
      const requestedMonth = sanitizeText(query.month, 10);
      const selectedMonth =
        requestedMonth && availableMonths.includes(requestedMonth) ? requestedMonth : currentMonthKey();

      const activeProducts = products.filter((p) => p.active);
      const totalStockUnits = activeProducts.reduce((acc, p) => acc + p.stock, 0);
      const lowStockProducts = activeProducts
        .filter((p) => p.stock <= p.minStock)
        .sort((a, b) => a.stock - b.stock);
      const outOfStockCount = activeProducts.filter((p) => p.stock === 0).length;
      const activeProductIds = new Set(activeProducts.map((p) => p.id));

      const monthSales = movements.filter(
        (m) =>
          m.type === 'VENDA' &&
          activeProductIds.has(m.productId) &&
          parseMonthKey(m.createdAt) === selectedMonth
      );
      const monthlyUnitsSold = monthSales.reduce((acc, s) => acc + s.quantity, 0);
      const monthlyRevenue = Number(monthSales.reduce((acc, s) => acc + s.totalRevenue, 0).toFixed(2));
      const monthlyCost = Number(monthSales.reduce((acc, s) => acc + s.totalCost, 0).toFixed(2));
      const monthlyProfit = Number(monthSales.reduce((acc, s) => acc + s.profit, 0).toFixed(2));
      const monthlyMarginPercent =
        monthlyRevenue > 0 ? Number(((monthlyProfit / monthlyRevenue) * 100).toFixed(1)) : 0;

      const seriesMonths = availableMonths.slice(0, 6).reverse();
      const monthlySeries: MonthlySeriesPoint[] = seriesMonths.map((mKey) => {
        const sales = movements.filter(
          (m) =>
            m.type === 'VENDA' &&
            activeProductIds.has(m.productId) &&
            parseMonthKey(m.createdAt) === mKey
        );
        const rev = Number(sales.reduce((acc, s) => acc + s.totalRevenue, 0).toFixed(2));
        const cost = Number(sales.reduce((acc, s) => acc + s.totalCost, 0).toFixed(2));
        const prof = Number(sales.reduce((acc, s) => acc + s.profit, 0).toFixed(2));
        const units = sales.reduce((acc, s) => acc + s.quantity, 0);
        return {
          month: mKey,
          label: formatMonthLabel(mKey),
          revenue: canViewFinancials ? rev : 0,
          cost: canViewFinancials ? cost : 0,
          profit: canViewFinancials ? prof : 0,
          unitsSold: units,
        };
      });

      const allRows = canViewFinancials
        ? buildMonthlyProductRows(products.filter((p) => p.active), movements, selectedMonth)
        : [];
      const topProducts = allRows.filter((r) => r.unitsSold > 0).slice(0, 5);
      const maskedLowStock = lowStockProducts.map((p) =>
        maskProductFinancials(p, canViewFinancials || user.permissions.manageProducts)
      );
      const recentMovements = movements
        .filter((m) => activeProductIds.has(m.productId))
        .slice(0, 8)
        .map((m) => maskMovementFinancials(m, canViewFinancials));

      const payload: DashboardPayload = {
        selectedMonth,
        availableMonths,
        canViewFinancials,
        kpis: {
          activeProducts: activeProducts.length,
          totalStockUnits,
          lowStockCount: lowStockProducts.length,
          outOfStockCount,
          monthlyUnitsSold,
          monthlyRevenue: canViewFinancials ? monthlyRevenue : null,
          monthlyCost: canViewFinancials ? monthlyCost : null,
          monthlyProfit: canViewFinancials ? monthlyProfit : null,
          monthlyMarginPercent: canViewFinancials ? monthlyMarginPercent : null,
        },
        monthlySeries,
        topProducts,
        lowStockProducts: maskedLowStock,
        recentMovements,
      };

      return payload;
    }
  );

  // Products
  app.get(
    '/api/categories',
    {
      preHandler: [
        requireAuth,
        requireAnyPermission(['viewProducts', 'manageProducts', 'stockEntry', 'stockWriteOff', 'viewReports']),
      ],
    },
    async () => {
      const defaultNames = [
        'Suplementos',
        'Vitaminas & Minerais',
        'Dermocosméticos',
        'Nutrição Esportiva',
        'Fitoterápicos',
      ];

      await Promise.all(
        defaultNames.map((name) =>
          prisma.productCategory.upsert({
            where: { name },
            create: { id: createId('cat'), name },
            update: {},
          })
        )
      );

      const [categories, products] = await Promise.all([
        prisma.productCategory.findMany(),
        prisma.product.findMany({ select: { category: true } }),
      ]);
      const names = new Set(categories.map((category) => category.name));
      for (const product of products) {
        if (product.category.trim()) names.add(product.category.trim());
      }

      const rows = await Promise.all(
        Array.from(names).map(async (name) => {
          const existing = categories.find((category) => category.name === name);
          if (existing) return existing;
          return prisma.productCategory.create({
            data: { id: createId('cat'), name },
          });
        })
      );

      return {
        categories: rows
          .map((category) => ({
            id: category.id,
            name: category.name,
            createdAt: category.createdAt.toISOString(),
            updatedAt: category.updatedAt.toISOString(),
          }))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      };
    }
  );

  app.post(
    '/api/categories',
    { preHandler: [requireAuth, requireAnyPermission(['manageProducts'])] },
    async (request, reply) => {
      const actor = request.currentUser!;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const name = sanitizeText(body.name, 80);
      if (!name || name.length < 2) {
        return reply.code(400).send({ error: 'Informe um nome de categoria válido.' });
      }

      try {
        const existing = await prisma.productCategory.findUnique({ where: { name } });
        if (existing) {
          return reply.code(409).send({ error: 'Já existe uma categoria com esse nome.' });
        }

        const category = await prisma.$transaction(async (tx) => {
          const created = await tx.productCategory.create({
            data: { id: createId('cat'), name },
          });
          await appendAuditLog(tx, {
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            action: 'PRODUCT_UPDATE',
            entityType: 'product',
            entityId: created.id,
            entityLabel: created.name,
            summary: `Cadastrou a categoria "${created.name}".`,
            before: null,
            after: { category: created.name },
          });
          return created;
        });

        return reply.code(201).send({
          category: {
            id: category.id,
            name: category.name,
            createdAt: category.createdAt.toISOString(),
            updatedAt: category.updatedAt.toISOString(),
          },
        });
      } catch (err) {
        if (err instanceof HttpRouteError) {
          return reply.code(err.status).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  app.patch(
    '/api/categories/:id',
    { preHandler: [requireAuth, requireAnyPermission(['manageProducts'])] },
    async (request, reply) => {
      const actor = request.currentUser!;
      const params = request.params as { id: string };
      const body = (request.body ?? {}) as Record<string, unknown>;
      const categoryId = sanitizeText(params.id, 64);
      const name = sanitizeText(body.name, 80);

      if (!name || name.length < 2) {
        return reply.code(400).send({ error: 'Informe um nome de categoria válido.' });
      }

      try {
        const category = await prisma.$transaction(async (tx) => {
          const existing = await tx.productCategory.findUnique({ where: { id: categoryId } });
          if (!existing) {
            throw new HttpRouteError(404, 'Categoria não encontrada.');
          }
          const allCategories = await tx.productCategory.findMany();
          const duplicate = allCategories.find(
            (item) =>
              item.id !== categoryId &&
              item.name.trim().toLocaleLowerCase('pt-BR') === name.trim().toLocaleLowerCase('pt-BR')
          );
          if (duplicate) {
            throw new HttpRouteError(409, 'Já existe uma categoria com esse nome.');
          }

          const updated = await tx.productCategory.update({
            where: { id: categoryId },
            data: { name },
          });

          await tx.product.updateMany({
            where: { category: existing.name },
            data: { category: name },
          });
          await tx.stockMovement.updateMany({
            where: { productCategory: existing.name },
            data: { productCategory: name },
          });

          await appendAuditLog(tx, {
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            action: 'PRODUCT_UPDATE',
            entityType: 'product',
            entityId: updated.id,
            entityLabel: updated.name,
            summary: `Renomeou a categoria "${existing.name}" para "${updated.name}".`,
            before: { category: existing.name },
            after: { category: updated.name },
          });

          return updated;
        });

        return {
          category: {
            id: category.id,
            name: category.name,
            createdAt: category.createdAt.toISOString(),
            updatedAt: category.updatedAt.toISOString(),
          },
        };
      } catch (err) {
        if (err instanceof HttpRouteError) {
          return reply.code(err.status).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  app.delete(
    '/api/categories/:id',
    { preHandler: [requireAuth, requireAnyPermission(['manageProducts'])] },
    async (request, reply) => {
      const actor = request.currentUser!;
      const params = request.params as { id: string };
      const categoryId = sanitizeText(params.id, 64);

      try {
        await prisma.$transaction(async (tx) => {
          const existing = await tx.productCategory.findUnique({ where: { id: categoryId } });
          if (!existing) {
            throw new HttpRouteError(404, 'Categoria não encontrada.');
          }
          if (existing.name === 'Sem categoria') {
            throw new HttpRouteError(400, 'A categoria "Sem categoria" não pode ser excluída.');
          }

          const usedByProducts = await tx.product.count({ where: { category: existing.name } });
          if (usedByProducts > 0) {
            const fallback = await tx.productCategory.upsert({
              where: { name: 'Sem categoria' },
              create: { id: createId('cat'), name: 'Sem categoria' },
              update: {},
            });

            await tx.product.updateMany({
              where: { category: existing.name },
              data: { category: fallback.name },
            });
            await tx.stockMovement.updateMany({
              where: { productCategory: existing.name },
              data: { productCategory: fallback.name },
            });
          }

          await tx.productCategory.delete({ where: { id: categoryId } });
          await appendAuditLog(tx, {
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            action: 'PRODUCT_UPDATE',
            entityType: 'product',
            entityId: existing.id,
            entityLabel: existing.name,
            summary: `Excluiu a categoria "${existing.name}".`,
            before: { category: existing.name },
            after: null,
          });
        });

        return reply.code(204).send();
      } catch (err) {
        if (err instanceof HttpRouteError) {
          return reply.code(err.status).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  app.get(
    '/api/products',
    {
      preHandler: [
        requireAuth,
        requireAnyPermission(['viewProducts', 'manageProducts', 'stockEntry', 'stockWriteOff', 'viewReports']),
      ],
    },
    async (request) => {
      const user = request.currentUser!;
      const canViewCost = user.permissions.viewReports || user.permissions.manageProducts;
      const rawProducts = await prisma.product.findMany();
      const products = rawProducts
        .map(toProductDto)
        .map((p) => maskProductFinancials(p, canViewCost))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      return { products, canViewCost };
    }
  );

  app.post(
    '/api/products',
    { preHandler: [requireAuth, requireAnyPermission(['manageProducts'])] },
    async (request, reply) => {
      const actor = request.currentUser!;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const sku = sanitizeText(body.sku, 40).toUpperCase();
      const name = sanitizeText(body.name, 140);
      const category = sanitizeText(body.category, 80);
      const unit = sanitizeText(body.unit, 30) || 'Unidade';
      const costPrice = Number(body.costPrice);
      const salePrice = Number(body.salePrice);
      const stock = Number(body.stock);
      const minStock = Number(body.minStock);

      if (!sku || sku.length < 2) {
        return reply.code(400).send({ error: 'SKU inválido.' });
      }
      if (!name || name.length < 2) {
        return reply.code(400).send({ error: 'Nome do produto é obrigatório.' });
      }
      if (!category) {
        return reply.code(400).send({ error: 'Categoria é obrigatória.' });
      }
      if (!Number.isFinite(costPrice) || costPrice < 0 || !Number.isFinite(salePrice) || salePrice <= 0) {
        return reply.code(400).send({ error: 'Informe valores válidos de custo e preço de revenda.' });
      }
      if (!Number.isInteger(stock) || stock < 0 || !Number.isInteger(minStock) || minStock < 0) {
        return reply
          .code(400)
          .send({ error: 'Estoque inicial e estoque mínimo devem ser inteiros não negativos.' });
      }

      try {
        const created = await prisma.$transaction(async (tx) => {
          const duplicate = await tx.product.findUnique({ where: { sku } });
          if (duplicate) {
            throw new HttpRouteError(409, `Já existe um produto cadastrado com o SKU ${sku}.`);
          }

          const now = new Date();
          const product = await tx.product.create({
            data: {
              id: createId('prod'),
              sku,
              name,
              category,
              unit,
              costPrice: Number(costPrice.toFixed(2)),
              salePrice: Number(salePrice.toFixed(2)),
              stock,
              minStock,
              active: true,
              createdAt: now,
              updatedAt: now,
            },
          });

          if (stock > 0) {
            await tx.stockMovement.create({
              data: {
                id: createId('mov'),
                productId: product.id,
                productSku: product.sku,
                productName: product.name,
                productCategory: product.category,
                type: 'ENTRADA',
                quantity: stock,
                unitCost: product.costPrice,
                unitPrice: 0,
                totalRevenue: 0,
                totalCost: Number((product.costPrice * stock).toFixed(2)),
                profit: 0,
                channelOrReason: 'Saldo Inicial no Cadastro',
                customerName: 'Estoque Central',
                actorId: actor.id,
                actorName: actor.name,
                createdAt: now,
              },
            });
          }

          await appendAuditLog(tx, {
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            action: 'PRODUCT_CREATE',
            entityType: 'product',
            entityId: product.id,
            entityLabel: `${product.sku} · ${product.name}`,
            summary: `Cadastrou o produto "${product.name}" (SKU ${product.sku}) com ${product.stock} un.`,
            before: null,
            after: {
              sku: product.sku,
              name: product.name,
              category: product.category,
              costPrice: product.costPrice,
              salePrice: product.salePrice,
              stock: product.stock,
              minStock: product.minStock,
            },
          });

          return product;
        });

        return reply.code(201).send({ product: toProductDto(created) });
      } catch (err) {
        if (err instanceof HttpRouteError) {
          return reply.code(err.status).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  app.patch(
    '/api/products/:id',
    { preHandler: [requireAuth, requireAnyPermission(['manageProducts'])] },
    async (request, reply) => {
      const actor = request.currentUser!;
      const params = request.params as { id: string };
      const body = (request.body ?? {}) as Record<string, unknown>;
      const productId = sanitizeText(params.id, 64);

      try {
        const updated = await prisma.$transaction(async (tx) => {
          const existing = await tx.product.findUnique({ where: { id: productId } });
          if (!existing) {
            throw new HttpRouteError(404, 'Produto não encontrado.');
          }

          const beforeSnapshot: Record<string, unknown> = {
            sku: existing.sku,
            name: existing.name,
            category: existing.category,
            unit: existing.unit,
            costPrice: existing.costPrice,
            salePrice: existing.salePrice,
            minStock: existing.minStock,
            active: existing.active,
          };

          let nextSku = existing.sku;
          if (body.sku !== undefined) {
            const candidate = sanitizeText(body.sku, 40).toUpperCase();
            if (!candidate || candidate.length < 2) throw new HttpRouteError(400, 'SKU inválido.');
            if (candidate !== existing.sku) {
              const dup = await tx.product.findUnique({ where: { sku: candidate } });
              if (dup) throw new HttpRouteError(409, `SKU ${candidate} já está em uso.`);
            }
            nextSku = candidate;
          }

          let nextName = existing.name;
          if (body.name !== undefined) {
            const candidate = sanitizeText(body.name, 140);
            if (!candidate || candidate.length < 2) throw new HttpRouteError(400, 'Nome inválido.');
            nextName = candidate;
          }

          let nextCategory = existing.category;
          if (body.category !== undefined) {
            const candidate = sanitizeText(body.category, 80);
            if (!candidate) throw new HttpRouteError(400, 'Categoria inválida.');
            nextCategory = candidate;
          }

          let nextUnit = existing.unit;
          if (body.unit !== undefined) {
            const candidate = sanitizeText(body.unit, 30);
            if (candidate) nextUnit = candidate;
          }

          let nextCost = existing.costPrice;
          if (body.costPrice !== undefined) {
            const candidate = Number(body.costPrice);
            if (!Number.isFinite(candidate) || candidate < 0) {
              throw new HttpRouteError(400, 'Custo unitário inválido.');
            }
            nextCost = Number(candidate.toFixed(2));
          }

          let nextSale = existing.salePrice;
          if (body.salePrice !== undefined) {
            const candidate = Number(body.salePrice);
            if (!Number.isFinite(candidate) || candidate <= 0) {
              throw new HttpRouteError(400, 'Preço de revenda inválido.');
            }
            nextSale = Number(candidate.toFixed(2));
          }

          let nextMin = existing.minStock;
          if (body.minStock !== undefined) {
            const candidate = Number(body.minStock);
            if (!Number.isInteger(candidate) || candidate < 0) {
              throw new HttpRouteError(400, 'Estoque mínimo inválido.');
            }
            nextMin = candidate;
          }

          let nextActive = existing.active;
          let statusChanged = false;
          if (typeof body.active === 'boolean' && body.active !== existing.active) {
            nextActive = body.active;
            statusChanged = true;
          }

          const saved = await tx.product.update({
            where: { id: existing.id },
            data: {
              sku: nextSku,
              name: nextName,
              category: nextCategory,
              unit: nextUnit,
              costPrice: nextCost,
              salePrice: nextSale,
              minStock: nextMin,
              active: nextActive,
              updatedAt: new Date(),
            },
          });

          const afterSnapshot: Record<string, unknown> = {
            sku: saved.sku,
            name: saved.name,
            category: saved.category,
            unit: saved.unit,
            costPrice: saved.costPrice,
            salePrice: saved.salePrice,
            minStock: saved.minStock,
            active: saved.active,
          };

          await appendAuditLog(tx, {
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            action: statusChanged ? 'PRODUCT_TOGGLE_STATUS' : 'PRODUCT_UPDATE',
            entityType: 'product',
            entityId: saved.id,
            entityLabel: `${saved.sku} · ${saved.name}`,
            summary: statusChanged
              ? `${saved.active ? 'Reativou' : 'Inativou'} o produto "${saved.name}".`
              : `Atualizou cadastro/preços do produto "${saved.name}".`,
            before: beforeSnapshot,
            after: afterSnapshot,
          });

          return saved;
        });

        return { product: toProductDto(updated) };
      } catch (err) {
        if (err instanceof HttpRouteError) {
          return reply.code(err.status).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  // Stock Movements
  app.get(
    '/api/movements',
    {
      preHandler: [
        requireAuth,
        requireAnyPermission(['viewProducts', 'stockEntry', 'stockWriteOff', 'viewReports']),
      ],
    },
    async (request) => {
      const user = request.currentUser!;
      const query = (request.query ?? {}) as Record<string, unknown>;
      const canViewFinancials = user.permissions.viewReports;
      const monthFilter = sanitizeText(query.month, 10);
      const typeFilter = sanitizeText(query.type, 20);
      const productFilter = sanitizeText(query.productId, 64);

      const where: Record<string, unknown> = {};
      if (typeFilter && typeFilter !== 'ALL') {
        where.type = typeFilter;
      }
      if (productFilter && productFilter !== 'ALL') {
        where.productId = productFilter;
      }

      const rawMovements = await prisma.stockMovement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 500,
      });

      let list = rawMovements.map(toMovementDto);
      if (monthFilter && monthFilter !== 'ALL') {
        list = list.filter((m) => parseMonthKey(m.createdAt) === monthFilter);
      }

      const movements = list.slice(0, 300).map((m) => maskMovementFinancials(m, canViewFinancials));
      return { movements, canViewFinancials };
    }
  );

  app.post('/api/movements', { preHandler: [requireAuth] }, async (request, reply) => {
    const actor = request.currentUser!;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const productId = sanitizeText(body.productId, 64);
    const type = sanitizeText(body.type, 20) as StockMovementType;
    const quantity = Number(body.quantity);
    const channelOrReason = sanitizeText(body.channelOrReason, 120);
    const customerName = sanitizeText(body.customerName, 120);
    const customUnitPrice = body.unitPrice !== undefined ? Number(body.unitPrice) : undefined;
    const customUnitCost = body.unitCost !== undefined ? Number(body.unitCost) : undefined;

    if (!['VENDA', 'ENTRADA', 'PERDA', 'AJUSTE'].includes(type)) {
      return reply.code(400).send({ error: 'Tipo de movimentação inválido.' });
    }
    if (type === 'ENTRADA' && !actor.permissions.stockEntry) {
      return reply.code(403).send({ error: 'Você não tem permissão para registrar entradas de estoque.' });
    }
    if (type !== 'ENTRADA' && !actor.permissions.stockWriteOff) {
      return reply.code(403).send({ error: 'Você não tem permissão para realizar baixas de estoque.' });
    }
    if (!productId) {
      return reply.code(400).send({ error: 'Selecione um produto.' });
    }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) {
      return reply.code(400).send({ error: 'A quantidade deve ser um número inteiro positivo.' });
    }
    if (!channelOrReason) {
      return reply.code(400).send({
        error: type === 'VENDA' ? 'Informe o canal de revenda.' : 'Informe o motivo ou fornecedor.',
      });
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        // Trava a linha até o fim da transação para baixas simultâneas não se sobrescreverem.
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
        const product = await tx.product.findUnique({ where: { id: productId } });
        if (!product) {
          throw new HttpRouteError(404, 'Produto não encontrado.');
        }
        if (!product.active && type !== 'ENTRADA') {
          throw new HttpRouteError(400, 'Não é possível dar baixa em um produto inativo.');
        }

        const prevStock = product.stock;
        if (type !== 'ENTRADA' && prevStock < quantity) {
          throw new HttpRouteError(
            400,
            `Estoque insuficiente para "${product.name}". Disponível: ${prevStock} ${product.unit}.`
          );
        }

        let unitPrice = 0;
        let unitCost = product.costPrice;
        let totalRevenue = 0;
        let totalCost = 0;
        let profit = 0;
        let nextStock = prevStock;
        let nextProductCost = product.costPrice;

        if (type === 'ENTRADA') {
          if (customUnitCost !== undefined && (!Number.isFinite(customUnitCost) || customUnitCost < 0)) {
            throw new HttpRouteError(400, 'Custo unitário de entrada inválido.');
          }
          if (customUnitCost !== undefined && actor.permissions.manageProducts) {
            unitCost = Number(customUnitCost.toFixed(2));
            nextProductCost = unitCost;
          }
          nextStock = prevStock + quantity;
          totalCost = Number((unitCost * quantity).toFixed(2));
        } else if (type === 'VENDA') {
          if (customUnitPrice !== undefined && (!Number.isFinite(customUnitPrice) || customUnitPrice <= 0)) {
            throw new HttpRouteError(400, 'Preço de venda inválido.');
          }
          unitPrice =
            customUnitPrice !== undefined && (actor.permissions.manageProducts || actor.permissions.viewReports)
              ? Number(customUnitPrice.toFixed(2))
              : product.salePrice;
          nextStock = prevStock - quantity;
          totalRevenue = Number((unitPrice * quantity).toFixed(2));
          totalCost = Number((unitCost * quantity).toFixed(2));
          profit = Number((totalRevenue - totalCost).toFixed(2));
        } else {
          nextStock = prevStock - quantity;
          totalCost = Number((unitCost * quantity).toFixed(2));
          profit = Number((-totalCost).toFixed(2));
        }

        const now = new Date();
        const updatedProduct = await tx.product.update({
          where: { id: product.id },
          data: {
            stock: nextStock,
            costPrice: nextProductCost,
            updatedAt: now,
          },
        });

        const movement = await tx.stockMovement.create({
          data: {
            id: createId('mov'),
            productId: updatedProduct.id,
            productSku: updatedProduct.sku,
            productName: updatedProduct.name,
            productCategory: updatedProduct.category,
            type,
            quantity,
            unitCost,
            unitPrice,
            totalRevenue,
            totalCost,
            profit,
            channelOrReason,
            customerName: customerName || (type === 'ENTRADA' ? 'Estoque Central' : 'Não informado'),
            actorId: actor.id,
            actorName: actor.name,
            createdAt: now,
          },
        });

        const auditAction =
          type === 'ENTRADA'
            ? 'STOCK_ENTRY'
            : type === 'VENDA'
              ? 'STOCK_WRITEOFF_SALE'
              : 'STOCK_WRITEOFF_ADJUST';

        const summary =
          type === 'ENTRADA'
            ? `Entrada de +${quantity} un. em "${updatedProduct.name}" (${channelOrReason}). Estoque: ${prevStock} -> ${nextStock}.`
            : type === 'VENDA'
              ? `Baixa por revenda de -${quantity} un. em "${updatedProduct.name}" (${channelOrReason}). Estoque: ${prevStock} -> ${nextStock}.`
              : `Baixa por ${type.toLowerCase()} de -${quantity} un. em "${updatedProduct.name}" (${channelOrReason}). Estoque: ${prevStock} -> ${nextStock}.`;

        await appendAuditLog(tx, {
          actorId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
          action: auditAction,
          entityType: 'stock',
          entityId: updatedProduct.id,
          entityLabel: `${updatedProduct.sku} · ${updatedProduct.name}`,
          summary,
          before: { stock: prevStock },
          after: {
            stock: nextStock,
            movementType: type,
            quantity,
            channelOrReason,
          },
        });

        return { movement, product: updatedProduct };
      });

      return reply.code(201).send({
        movement: maskMovementFinancials(toMovementDto(result.movement), actor.permissions.viewReports),
        product: maskProductFinancials(
          toProductDto(result.product),
          actor.permissions.viewReports || actor.permissions.manageProducts
        ),
      });
    } catch (err) {
      if (err instanceof HttpRouteError) {
        return reply.code(err.status).send({ error: err.message });
      }
      throw err;
    }
  });

  // Monthly Profit & Sales Report
  app.get(
    '/api/reports/monthly-profit',
    { preHandler: [requireAuth, requireAnyPermission(['viewReports'])] },
    async (request) => {
      const query = (request.query ?? {}) as Record<string, unknown>;
      const [rawProducts, rawMovements] = await Promise.all([
        prisma.product.findMany(),
        prisma.stockMovement.findMany({ orderBy: { createdAt: 'desc' } }),
      ]);

      const products = rawProducts.map(toProductDto);
      const movements = rawMovements.map(toMovementDto);

      const availableMonths = getAvailableMonths(movements);
      const requestedMonth = sanitizeText(query.month, 10);
      const month =
        requestedMonth === 'ALL'
          ? 'ALL'
          : requestedMonth && availableMonths.includes(requestedMonth)
            ? requestedMonth
            : currentMonthKey();

      const categoryFilter = sanitizeText(query.category, 80);
      const searchFilter = sanitizeText(query.search, 100).toLowerCase();

      let rows = buildMonthlyProductRows(products, movements, month);
      if (categoryFilter && categoryFilter !== 'ALL') {
        rows = rows.filter((r) => r.category === categoryFilter);
      }
      if (searchFilter) {
        rows = rows.filter(
          (r) =>
            r.name.toLowerCase().includes(searchFilter) ||
            r.sku.toLowerCase().includes(searchFilter) ||
            r.category.toLowerCase().includes(searchFilter)
        );
      }

      const matchingProductIds = new Set(rows.map((r) => r.productId));
      const sales = movements.filter(
        (m) =>
          m.type === 'VENDA' &&
          (month === 'ALL' || parseMonthKey(m.createdAt) === month) &&
          matchingProductIds.has(m.productId)
      );

      const totalUnitsSold = rows.reduce((acc, r) => acc + r.unitsSold, 0);
      const totalRevenue = Number(rows.reduce((acc, r) => acc + r.grossRevenue, 0).toFixed(2));
      const totalCost = Number(rows.reduce((acc, r) => acc + r.totalCost, 0).toFixed(2));
      const totalProfit = Number(rows.reduce((acc, r) => acc + r.netProfit, 0).toFixed(2));
      const averageMarginPercent =
        totalRevenue > 0 ? Number(((totalProfit / totalRevenue) * 100).toFixed(1)) : 0;

      const payload: MonthlyProfitReportPayload = {
        month,
        availableMonths,
        summary: {
          totalUnitsSold,
          totalRevenue,
          totalCost,
          totalProfit,
          averageMarginPercent,
        },
        rows,
        sales: sales.slice(0, 200),
      };

      return payload;
    }
  );

  // User & Permissions Management (Admin)
  app.get(
    '/api/users',
    { preHandler: [requireAuth, requireAnyPermission(['manageUsers'])] },
    async () => {
      const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
      return { users: users.map(toPublicUser) };
    }
  );

  app.post(
    '/api/users',
    { preHandler: [requireAuth, requireAnyPermission(['manageUsers'])] },
    async (request, reply) => {
      const actor = request.currentUser!;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const name = sanitizeText(body.name, 100);
      const emailRaw = body.email;
      const password = typeof body.password === 'string' ? body.password : '';
      const roleRaw = sanitizeText(body.role, 30) as UserRole;
      const permissionsRaw = body.permissions as Partial<Permissions> | undefined;

      if (!name || name.length < 2) {
        return reply.code(400).send({ error: 'Nome do usuário é obrigatório.' });
      }
      if (!isValidEmail(emailRaw)) {
        return reply.code(400).send({ error: 'E-mail inválido.' });
      }
      if (password.length < 8 || password.length > 128) {
        return reply.code(400).send({ error: 'A senha inicial deve ter entre 8 e 128 caracteres.' });
      }
      if (!['admin', 'gerente', 'operador', 'visualizador'].includes(roleRaw)) {
        return reply.code(400).send({ error: 'Perfil de acesso inválido.' });
      }

      const email = emailRaw.trim().toLowerCase();

      try {
        const created = await prisma.$transaction(async (tx) => {
          const dup = await tx.user.findUnique({ where: { email } });
          if (dup) {
            throw new HttpRouteError(409, `Já existe um usuário cadastrado com o e-mail ${email}.`);
          }

          const { hash, salt } = hashPassword(password);
          const permissions = normalizePermissions(roleRaw, permissionsRaw);

          const user = await tx.user.create({
            data: {
              id: createId('usr'),
              name,
              email,
              role: roleRaw,
              ...toPrismaPermissionFields(permissions),
              active: true,
              isPrimaryAdmin: false,
              passwordHash: hash,
              passwordSalt: salt,
              createdAt: new Date(),
              lastLoginAt: null,
            },
          });

          await appendAuditLog(tx, {
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            action: 'USER_CREATE',
            entityType: 'user',
            entityId: user.id,
            entityLabel: `${user.name} (${user.email})`,
            summary: `Criou o usuário "${user.name}" com perfil "${user.role}".`,
            before: null,
            after: {
              name: user.name,
              email: user.email,
              role: user.role,
              permissions,
              active: user.active,
            },
          });

          return user;
        });

        return reply.code(201).send({ user: toPublicUser(created) });
      } catch (err) {
        if (err instanceof HttpRouteError) {
          return reply.code(err.status).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  app.patch(
    '/api/users/:id',
    { preHandler: [requireAuth, requireAnyPermission(['manageUsers'])] },
    async (request, reply) => {
      const actor = request.currentUser!;
      const params = request.params as { id: string };
      const body = (request.body ?? {}) as Record<string, unknown>;
      const targetId = sanitizeText(params.id, 64);

      try {
        const updated = await prisma.$transaction(async (tx) => {
          const target = await tx.user.findUnique({ where: { id: targetId } });
          if (!target) {
            throw new HttpRouteError(404, 'Usuário não encontrado.');
          }

          const targetPublic = toPublicUser(target);
          const beforeSnapshot: Record<string, unknown> = {
            name: targetPublic.name,
            role: targetPublic.role,
            active: targetPublic.active,
            permissions: { ...targetPublic.permissions },
          };

          let nextName = target.name;
          if (body.name !== undefined) {
            const candidate = sanitizeText(body.name, 100);
            if (!candidate || candidate.length < 2) throw new HttpRouteError(400, 'Nome inválido.');
            nextName = candidate;
          }

          let nextRole = target.role as UserRole;
          if (body.role !== undefined) {
            const candidateRole = sanitizeText(body.role, 30) as UserRole;
            if (!['admin', 'gerente', 'operador', 'visualizador'].includes(candidateRole)) {
              throw new HttpRouteError(400, 'Perfil inválido.');
            }
            nextRole = candidateRole;
          }

          const nextPermissions =
            body.permissions !== undefined
              ? normalizePermissions(nextRole, body.permissions as Partial<Permissions>)
              : body.role !== undefined
                ? normalizePermissions(nextRole)
                : targetPublic.permissions;

          if (target.id === actor.id && !nextPermissions.manageUsers) {
            throw new HttpRouteError(
              400,
              'Você não pode remover sua própria permissão de gerenciar usuários.'
            );
          }

          let nextActive = target.active;
          let action: 'USER_UPDATE_PERMISSIONS' | 'USER_TOGGLE_STATUS' | 'USER_RESET_PASSWORD' =
            'USER_UPDATE_PERMISSIONS';
          let summary = `Atualizou permissões e perfil de "${nextName}" (${nextRole}).`;

          if (typeof body.active === 'boolean') {
            if (target.id === actor.id && !body.active) {
              throw new HttpRouteError(
                400,
                'Você não pode desativar sua própria conta enquanto está conectado.'
              );
            }
            if (target.isPrimaryAdmin && !body.active) {
              throw new HttpRouteError(400, 'O administrador principal não pode ser desativado.');
            }
            if (body.active !== target.active) {
              nextActive = body.active;
              action = 'USER_TOGGLE_STATUS';
              summary = `${nextActive ? 'Reativou' : 'Desativou'} a conta de "${nextName}".`;
            }
          }

          let nextHash = target.passwordHash;
          let nextSalt = target.passwordSalt;
          if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
            if (body.newPassword.length < 8 || body.newPassword.length > 128) {
              throw new HttpRouteError(400, 'A nova senha deve ter entre 8 e 128 caracteres.');
            }
            const generated = hashPassword(body.newPassword);
            nextHash = generated.hash;
            nextSalt = generated.salt;
            action = 'USER_RESET_PASSWORD';
            summary = `Redefiniu a senha de acesso do usuário "${nextName}".`;
          }

          const saved = await tx.user.update({
            where: { id: target.id },
            data: {
              name: nextName,
              role: nextRole,
              ...toPrismaPermissionFields(nextPermissions),
              active: nextActive,
              passwordHash: nextHash,
              passwordSalt: nextSalt,
            },
          });

          await appendAuditLog(tx, {
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            action,
            entityType: 'user',
            entityId: saved.id,
            entityLabel: `${saved.name} (${saved.email})`,
            summary,
            before: beforeSnapshot,
            after: {
              name: saved.name,
              role: saved.role,
              active: saved.active,
              permissions: nextPermissions,
            },
          });

          return saved;
        });

        return { user: toPublicUser(updated) };
      } catch (err) {
        if (err instanceof HttpRouteError) {
          return reply.code(err.status).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  // Audit Logs
  app.get(
    '/api/audit-logs',
    { preHandler: [requireAuth, requireAnyPermission(['viewAuditLogs'])] },
    async (request) => {
      const query = (request.query ?? {}) as Record<string, unknown>;
      const entityType = sanitizeText(query.entityType, 30);
      const action = sanitizeText(query.action, 50);
      const actorId = sanitizeText(query.actorId, 64);
      const search = sanitizeText(query.search, 100).toLowerCase();
      const limitParam = Number(query.limit);
      const limit = Number.isInteger(limitParam) && limitParam > 0 && limitParam <= 500 ? limitParam : 150;

      const where: Record<string, unknown> = {};
      if (entityType && entityType !== 'ALL') where.entityType = entityType;
      if (action && action !== 'ALL') where.action = action;
      if (actorId && actorId !== 'ALL') where.actorId = actorId;

      const [rawLogs, users] = await Promise.all([
        prisma.auditLog.findMany({
          where,
          orderBy: { timestamp: 'desc' },
          take: 500,
        }),
        prisma.user.findMany({
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        }),
      ]);

      let logs = rawLogs.map(toAuditLogDto);
      if (search) {
        logs = logs.filter(
          (l) =>
            l.summary.toLowerCase().includes(search) ||
            l.entityLabel.toLowerCase().includes(search) ||
            l.actorName.toLowerCase().includes(search) ||
            l.actorEmail.toLowerCase().includes(search)
        );
      }

      return {
        logs: logs.slice(0, limit),
        totalCount: logs.length,
        actors: users,
      };
    }
  );

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    await app.register(middie);
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      if (req.url && req.url.startsWith('/api/')) {
        next();
        return;
      }
      vite.middlewares(req, res, next);
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      await app.register(fastifyStatic, {
        root: distDir,
        prefix: '/',
      });
      app.setNotFoundHandler((req, reply) => {
        if (req.url.startsWith('/api/')) {
          return reply.code(404).send({ error: 'Rota não encontrada.' });
        }
        return reply.sendFile('index.html');
      });
    }
  }

  await app.listen({ port: PORT, host: '0.0.0.0' });
  console.log(`Fórmula Plus Fastify+Prisma server listening on http://0.0.0.0:${PORT}`);
}

startServer().catch((err) => {
  console.error('Failed to start Fastify server:', err);
  process.exit(1);
});
