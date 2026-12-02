"""Shared SQL installation for the project-owned database."""
from pathlib import Path


def seed_database(cursor, root: Path):
    for filename in ('001_schema.sql', '002_seed.sql'):
        for statement in (root / 'database' / filename).read_text(encoding='utf-8').split(';'):
            if statement.strip():
                cursor.execute(statement)


def upgrade_database(cursor, root: Path):
    source = (root / 'database' / '004_week12.sql').read_text(encoding='utf-8')
    columns, programs = source.split('DELIMITER //', 1)
    for column, statement in zip(('renewal_seq', 'last_renewed_on'), columns.strip().rstrip(';').split(';'), strict=True):
        cursor.execute('''SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
                          AND TABLE_NAME='subscription' AND COLUMN_NAME=%s''', (column,))
        if not cursor.fetchone():
            cursor.execute(statement)

    for statement in programs.split('DELIMITER ;', 1)[0].strip().rstrip('/').split('//'):
        _, kind, name, *_ = statement.replace('(', ' ', 1).split()
        if kind == 'TRIGGER':
            cursor.execute('''SELECT 1 FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()
                              AND TRIGGER_NAME=%s''', (name,))
        else:
            cursor.execute('''SELECT 1 FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE()
                              AND ROUTINE_TYPE='PROCEDURE' AND ROUTINE_NAME=%s''', (name,))
        if not cursor.fetchone():
            cursor.execute(statement)
