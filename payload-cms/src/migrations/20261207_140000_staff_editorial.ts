import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE IF NOT EXISTS payload_staff_operations (
    operation_id TEXT PRIMARY KEY NOT NULL,
    attempt_id TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    actor TEXT NOT NULL,
    issuer TEXT NOT NULL,
    subject TEXT NOT NULL,
    conversation TEXT NOT NULL,
    entry_id INTEGER NOT NULL,
    base_version_id INTEGER NOT NULL,
    result_version_id INTEGER REFERENCES _experiences_v(id) ON DELETE SET NULL,
    saved_at TEXT NOT NULL
  )`);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS payload_staff_operations_result ON payload_staff_operations(result_version_id)`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE IF EXISTS payload_staff_operations`);
}
