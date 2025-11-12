import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddSortByToChartConfig1762766000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 检查列是否已存在
    const table = await queryRunner.getTable('chart_configs');
    const sortByColumn = table?.findColumnByName('sort_by');

    if (!sortByColumn) {
      await queryRunner.addColumn(
        'chart_configs',
        new TableColumn({
          name: 'sort_by',
          type: 'varchar',
          length: '20',
          isNullable: true,
        })
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('chart_configs', 'sort_by');
  }
}
