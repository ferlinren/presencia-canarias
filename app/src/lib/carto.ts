import { query } from '@carto/api-client';
import SQL from '../data/sql.json';

export const cartoConfig = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL as string,
  accessToken: import.meta.env.VITE_API_ACCESS_TOKEN as string,
  connectionName: (import.meta.env.VITE_CONNECTION_NAME as string) || 'carto_dw',
};

export type SqlKey = Exclude<keyof typeof SQL, '_comment' | '_tables'>;

/** Runs one of the granted queries (text must stay identical to the token grant). */
export async function runSql<T = Record<string, unknown>>(key: SqlKey, queryParameters?: Record<string, string>): Promise<T[]> {
  const res = await query({ ...cartoConfig, sqlQuery: SQL[key], ...(queryParameters ? { queryParameters } : {}) });
  return res.rows as T[];
}
