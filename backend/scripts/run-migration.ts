import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';

async function runMigration() {
  // 读取数据库配置
  const config = {
    type: 'mysql' as const,
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    username: process.env.DB_USERNAME || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: process.env.DB_DATABASE || 'data_fetch_analysis',
  };

  console.log('连接数据库...');
  const dataSource = new DataSource(config);
  await dataSource.initialize();

  try {
    // 读取迁移文件
    const migrationFile = path.join(__dirname, '../migrations/add-parameter-mappings.sql');
    const sql = fs.readFileSync(migrationFile, 'utf-8');

    console.log('执行迁移脚本...');
    console.log(sql);

    // 执行 SQL
    await dataSource.query(sql);

    console.log('✅ 迁移执行成功！');
  } catch (error) {
    console.error('❌ 迁移执行失败:', error.message);
    throw error;
  } finally {
    await dataSource.destroy();
  }
}

runMigration()
  .then(() => {
    console.log('迁移完成');
    process.exit(0);
  })
  .catch((error) => {
    console.error('迁移失败:', error);
    process.exit(1);
  });
