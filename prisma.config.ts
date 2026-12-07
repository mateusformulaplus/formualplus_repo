import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    // Comandos de schema usam a conexão em modo sessão (DIRECT_URL).
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  },
});
