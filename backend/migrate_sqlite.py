"""Copy a previous local SQLite home into a fresh PostgreSQL database before starting the app."""
import argparse
import json
import sqlite3
from pathlib import Path

from psycopg.types.json import Jsonb

from .settings import database_url
from .storage import Store, TABLES


def migrate(source, store):
    legacy = sqlite3.connect(source.resolve().as_uri() + '?mode=ro', uri=True)
    try:
        legacy.execute('BEGIN')
        available = {r[0] for r in legacy.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {'setting','item','room','state_log'}.issubset(available):
            raise ValueError('未识别到栖居旧版数据库。')
        with store.transaction(write=True) as target:
            if any(store.all(target, name) for name in TABLES) or target.execute('SELECT 1 FROM state_log LIMIT 1').fetchone():
                raise ValueError('目标数据库已有内容。请指定新的空数据库。')
            for table in TABLES:
                if table in available:
                    for (body,) in legacy.execute(f'SELECT body FROM {table} ORDER BY rowid'):
                        store.put(target, table, json.loads(body))
            for ident, body in legacy.execute('SELECT item_id,body FROM state_log ORDER BY id'):
                target.execute('INSERT INTO state_log(item_id,body) VALUES (%s,%s)', (ident, Jsonb(json.loads(body))))
    finally:
        legacy.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    migrate(parser.parse_args().source, Store(database_url()))
    print('户型、设备、命令和历史记录已迁入 PostgreSQL。')
