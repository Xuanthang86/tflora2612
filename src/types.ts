export interface D1PreparedStatement {
  bind(...values: any[]): D1PreparedStatement;
  first<T = Record<string, any>>(colName?: string): Promise<T | null>;
  all<T = Record<string, any>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta?: Record<string, any> }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = any>(statements: D1PreparedStatement[]): Promise<T[]>;
}

export interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SETUP_TOKEN?: string;
  IMAGEKIT_PRIVATE_KEY?: string;
  IMAGEKIT_PUBLIC_KEY?: string;
  IMAGEKIT_URL_ENDPOINT?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_BASE_URL?: string;
  CF_AIG_TOKEN?: string;
  FB_PAGE_ID?: string;
  FB_PAGE_ACCESS_TOKEN?: string;
  WINDSOR_API_KEY?: string;
  WINDSOR_ACCOUNT_ID?: string;
  WINDSOR_EXPORT_URL?: string;
  GOOGLE_CLOUD_PROJECT_ID?: string;
  GOOGLE_DRIVE_FOLDER_ID?: string;
  GOOGLE_SHEETS_SPREADSHEET_ID?: string;
  GA4_PROPERTY_ID?: string;
  GA4_ACCESS_TOKEN?: string;
  GSC_SITE_URL?: string;
  GSC_ACCESS_TOKEN?: string;
  GOOGLE_SERVICE_ACCOUNT_JSON?: string;
  GOOGLE_CLIENT_EMAIL?: string;
  GOOGLE_PRIVATE_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
  MARKETING_CRON_SECRET?: string;
  INDEXNOW_KEY?: string;
}

export type Row = Record<string, any>;

export type AuthCtx =
  | { kind: 'user'; user: Row; perms: string[]; ip: string }
  | { kind: 'ai'; token: Row; scopes: string[]; ip: string };
