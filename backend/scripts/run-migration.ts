import { createConnection } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';

async function runMigration() {
  const connection = await createConnection({
    type: 'mysql',
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306'),
    username: process.env.DB_USERNAME || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_DATABASE || 'data_fetch_analysis',
  });

  try {
    const migrationFile = path.join(__dirname, '../migrations/add-data-views-table.sql');
    const sql = fs.readFileSync(migrationFile, 'utf8');
    
    console.log('Running migration: add-data-views-table.sql');
    await connection.query(sql);
    console.log('Migration completed successfully!');
  } catch (error) {
    console.error('Migration failed:', error);
    throw error;
  } finally {
    await connection.close();
  }
}

runMigration()
  .then(() => {
    console.log('All migrations completed');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Migration error:', error);
    process.exit(1);
  });
