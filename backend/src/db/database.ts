import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env.js';

export interface WrappedStatement {
  get(...params: SQLInputValue[]): unknown;
  all(...params: SQLInputValue[]): unknown[];
  run(...params: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}

export interface DbClient {
  exec(sql: string): void;
  pragma(sql: string): void;
  prepare(sql: string): WrappedStatement;
  transaction<T>(fn: () => T): () => T;
  close(): void;
}

class NodeSqliteClient implements DbClient {
  private readonly raw: DatabaseSync;

  constructor(dbPath: string) {
    this.raw = new DatabaseSync(dbPath);
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  pragma(pragmaStmt: string): void {
    this.raw.exec(`PRAGMA ${pragmaStmt}`);
  }

  prepare(sql: string): WrappedStatement {
    const stmt = this.raw.prepare(sql);
    return {
      get: (...params: SQLInputValue[]) => stmt.get(...params),
      all: (...params: SQLInputValue[]) => stmt.all(...params),
      run: (...params: SQLInputValue[]) => stmt.run(...params)
    };
  }

  transaction<T>(fn: () => T): () => T {
    return () => {
      this.raw.exec('BEGIN');
      try {
        const result = fn();
        this.raw.exec('COMMIT');
        return result;
      } catch (err) {
        this.raw.exec('ROLLBACK');
        throw err;
      }
    };
  }

  close(): void {
    this.raw.close();
  }
}

let dbInstance: DbClient | null = null;

export function getDb(customPath?: string): DbClient {
  if (dbInstance) return dbInstance;

  const targetPath = customPath ?? env.databasePath;
  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const client = new NodeSqliteClient(targetPath);
  if (targetPath !== ':memory:') {
    client.pragma('journal_mode = WAL');
  }
  client.pragma('foreign_keys = ON');
  dbInstance = client;
  return dbInstance;
}

export function resetDbForTests(dbPath = ':memory:'): DbClient {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  return getDb(dbPath);
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
