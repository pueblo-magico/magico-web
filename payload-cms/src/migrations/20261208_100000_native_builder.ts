import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE experiences ADD COLUMN page_layout TEXT`);
  await db.run(sql`ALTER TABLE _experiences_v ADD COLUMN version_page_layout TEXT`);
  await db.run(sql`ALTER TABLE proposals ADD COLUMN page_layout TEXT`);
  await db.run(sql`ALTER TABLE _proposals_v ADD COLUMN version_page_layout TEXT`);
  await db.run(sql`ALTER TABLE _experiences_v ADD COLUMN version_builder_operation TEXT`);
  await db.run(sql`ALTER TABLE _proposals_v ADD COLUMN version_builder_operation TEXT`);
  await db.run(sql`ALTER TABLE experiences ADD COLUMN builder_operation TEXT`);
  await db.run(sql`ALTER TABLE proposals ADD COLUMN builder_operation TEXT`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE experiences DROP COLUMN page_layout`);
  await db.run(sql`ALTER TABLE _experiences_v DROP COLUMN version_page_layout`);
  await db.run(sql`ALTER TABLE proposals DROP COLUMN page_layout`);
  await db.run(sql`ALTER TABLE _proposals_v DROP COLUMN version_page_layout`);
  await db.run(sql`ALTER TABLE _experiences_v DROP COLUMN version_builder_operation`);
  await db.run(sql`ALTER TABLE _proposals_v DROP COLUMN version_builder_operation`);
  await db.run(sql`ALTER TABLE experiences DROP COLUMN builder_operation`);
  await db.run(sql`ALTER TABLE proposals DROP COLUMN builder_operation`);
}
