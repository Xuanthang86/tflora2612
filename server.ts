import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker, { type D1Database, type D1PreparedStatement, type Env, type Fetcher } from './worker';

const ROOT = process.cwd();

function loadEnvFile(filename: string) {
  const filePath = path.join(ROOT, filename);
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile('.env');
loadEnvFile('.dev.vars');

function createSqliteD1(dbPath: string): D1Database {
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP);');

  const migrationsDir = path.join(ROOT, 'migrations');
  const migSource = fs.existsSync(migrationsDir) ? migrationsDir : ROOT;
  const migrations = fs.readdirSync(migSource)
    .filter((file) => /^[0-9]{4}_.*\.sql$/.test(file))
    .sort();
  const checkStmt = sqlite.prepare('SELECT 1 FROM _migrations WHERE name = ?');
  const markStmt = sqlite.prepare('INSERT INTO _migrations (name) VALUES (?)');

  for (const file of migrations) {
    const already = checkStmt.get(file);
    if (already) continue;
    const sqlPath = path.join(migSource, file);
    if (!fs.existsSync(sqlPath)) continue;
    const sql = fs.readFileSync(sqlPath, 'utf8');
    sqlite.exec('BEGIN');
    try {
      sqlite.exec(sql);
      markStmt.run(file);
      sqlite.exec('COMMIT');
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  const normalizeParam = (v: unknown) => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v as string | number | bigint | Uint8Array;
  };

  class PreparedStatement implements D1PreparedStatement {
    private params: unknown[] = [];
    constructor(private query: string, params: unknown[] = []) {
      this.params = params;
    }
    bind(...values: unknown[]): D1PreparedStatement {
      return new PreparedStatement(this.query, values.map(normalizeParam));
    }
    async first<T = Record<string, any>>(colName?: string): Promise<T | null> {
      const stmt = sqlite.prepare(this.query);
      const row = stmt.get(...(this.params as any[])) as Record<string, any> | undefined;
      if (!row) return null;
      if (colName) return (row[colName] ?? null) as T | null;
      return { ...row } as T;
    }
    async all<T = Record<string, any>>(): Promise<{ results: T[] }> {
      const stmt = sqlite.prepare(this.query);
      const rows = stmt.all(...(this.params as any[])) as Record<string, any>[];
      return { results: rows.map((r) => ({ ...r }) as T) };
    }
    async run(): Promise<{ success: boolean; meta?: Record<string, any> }> {
      const stmt = sqlite.prepare(this.query);
      const info = stmt.run(...(this.params as any[]));
      return {
        success: true,
        meta: {
          changes: Number(info.changes),
          last_row_id: Number(info.lastInsertRowid),
        },
      };
    }
    _execSync() {
      const stmt = sqlite.prepare(this.query);
      return stmt.run(...(this.params as any[]));
    }
  }

  return {
    prepare(query: string) {
      return new PreparedStatement(query);
    },
    async batch<T = any>(statements: D1PreparedStatement[]): Promise<T[]> {
      sqlite.exec('BEGIN');
      try {
        const out: T[] = [];
        for (const st of statements) {
          if (st instanceof PreparedStatement) {
            const info = st._execSync();
            out.push({ success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } } as T);
          } else {
            out.push((await st.run()) as T);
          }
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

let db: D1Database;
try {
  db = createSqliteD1('/tmp/tflora.db');
} catch {
  db = createSqliteD1(':memory:');
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const ASSETS: Fetcher = {
  async fetch(input: RequestInfo | URL): Promise<Response> {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/' || pathname === '/index.html') {
      const html = fs.readFileSync(path.join(ROOT, 'index.html'));
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
    }
    if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') {
      const html = fs.readFileSync(path.join(ROOT, 'admin.html'));
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
    }

    const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '').replace(/^\/+/, '');
    const ext = path.extname(safeRel).toLowerCase();
    for (const baseDir of [path.join(ROOT, 'public'), ROOT]) {
      const candidate = path.resolve(baseDir, safeRel);
      if (
        candidate.startsWith(baseDir + path.sep) &&
        ext in MIME &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        return new Response(fs.readFileSync(candidate), {
          status: 200,
          headers: {
            'content-type': MIME[ext],
            'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=86400',
          },
        });
      }
    }

    const fallback = fs.readFileSync(path.join(ROOT, 'index.html'));
    return new Response(fallback, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
  },
};

const env: Env = {
  DB: db,
  ASSETS,
  SETUP_TOKEN: process.env.SETUP_TOKEN,
  IMAGEKIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY,
  IMAGEKIT_PUBLIC_KEY: process.env.IMAGEKIT_PUBLIC_KEY,
  IMAGEKIT_URL_ENDPOINT: process.env.IMAGEKIT_URL_ENDPOINT,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  GEMINI_BASE_URL: process.env.GEMINI_BASE_URL,
  CF_AIG_TOKEN: process.env.CF_AIG_TOKEN,
  FB_PAGE_ID: process.env.FB_PAGE_ID,
  FB_PAGE_ACCESS_TOKEN: process.env.FB_PAGE_ACCESS_TOKEN,
  WINDSOR_API_KEY: process.env.WINDSOR_API_KEY,
  WINDSOR_ACCOUNT_ID: process.env.WINDSOR_ACCOUNT_ID,
  WINDSOR_EXPORT_URL: process.env.WINDSOR_EXPORT_URL,
  GOOGLE_CLOUD_PROJECT_ID: process.env.GOOGLE_CLOUD_PROJECT_ID,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  GOOGLE_REFRESH_TOKEN: process.env.GOOGLE_REFRESH_TOKEN,
  GOOGLE_SERVICE_ACCOUNT_JSON: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
  GOOGLE_DRIVE_FOLDER_ID: process.env.GOOGLE_DRIVE_FOLDER_ID,
  GOOGLE_SHEETS_SPREADSHEET_ID: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
  GA4_PROPERTY_ID: process.env.GA4_PROPERTY_ID,
  GA4_ACCESS_TOKEN: process.env.GA4_ACCESS_TOKEN,
  GSC_SITE_URL: process.env.GSC_SITE_URL,
  GSC_ACCESS_TOKEN: process.env.GSC_ACCESS_TOKEN,
  MARKETING_CRON_SECRET: process.env.MARKETING_CRON_SECRET,
};

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader)?.split(',')[0]?.trim() || 'http';
    const host = req.headers.host || '0.0.0.0:3000';
    const fullUrl = `${proto}://${host}${req.url || '/'}`;

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, item);
      } else {
        headers.set(k, v);
      }
    }

    const method = req.method || 'GET';
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const rawBody = hasBody ? await readBody(req) : undefined;

    const webReq = new Request(fullUrl, {
      method,
      headers,
      body: hasBody && rawBody && rawBody.length > 0 ? new Uint8Array(rawBody) : undefined,
    });

    const webRes = await worker.fetch(webReq, env);

    res.statusCode = webRes.status;
    const setCookies = typeof (webRes.headers as any).getSetCookie === 'function'
      ? ((webRes.headers as any).getSetCookie() as string[])
      : [];

    webRes.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') return;
      res.setHeader(key, value);
    });
    if (setCookies.length > 0) {
      res.setHeader('set-cookie', setCookies);
    }

    const buf = Buffer.from(await webRes.arrayBuffer());
    res.end(buf);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json');
    }
    res.end(JSON.stringify({ error: 'Lỗi hệ thống, vui lòng thử lại' }));
  }
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`T Flora server listening on http://0.0.0.0:${PORT}`);
});
