import { readFileSync } from 'node:fs';
import postgres from 'postgres';
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL');
const sql = postgres(url, { max: 1, prepare: false, onnotice() {} });
await sql.unsafe(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
await sql.end();
console.log('Database ready.');
