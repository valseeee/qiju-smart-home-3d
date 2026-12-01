"""Transactional PostgreSQL repository for one household."""
import json
from contextlib import contextmanager
from pathlib import Path

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parents[1]
TABLES = ('room', 'wall', 'item', 'command', 'scene_run', 'setting', 'cleaning', 'backup')


def read_config(name):
    return json.loads((ROOT / 'config' / (name + '.json')).read_text(encoding='utf-8'))


def query(table, statement):
    if table not in TABLES:
        raise ValueError('Unknown household table')
    return sql.SQL(statement).format(sql.Identifier(table))


class Store:
    def __init__(self, dsn, on_commit=None):
        self.dsn = dsn
        self.on_commit = on_commit
        with psycopg.connect(dsn) as db:
            db.execute((ROOT / 'sql' / 'schema.sql').read_text(encoding='utf-8'))

    @contextmanager
    def transaction(self, write=False):
        with psycopg.connect(self.dsn) as db:
            if write:
                # Serialize commands, layout changes and restore across threads for one household.
                db.execute('SELECT pg_advisory_xact_lock(731094)')
            else:
                db.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
            yield db
        if write and self.on_commit:
            self.on_commit()

    @staticmethod
    def all(db, table):
        return [r[0] for r in db.execute(query(table, 'SELECT body FROM {} ORDER BY seq'))]

    @staticmethod
    def recent(db, table, limit):
        return [r[0] for r in db.execute(query(table, 'SELECT body FROM {} ORDER BY seq DESC LIMIT %s'), (limit,))]

    @staticmethod
    def get(db, table, ident):
        row = db.execute(query(table, 'SELECT body FROM {} WHERE id=%s'), (ident,)).fetchone()
        return row[0] if row else None

    @staticmethod
    def put(db, table, obj):
        db.execute(query(table, 'INSERT INTO {}(id,body) VALUES(%s,%s) ON CONFLICT(id) DO UPDATE SET body=excluded.body'),
                   (obj['id'], Jsonb(obj)))

    @staticmethod
    def remove(db, table, ident):
        db.execute(query(table, 'DELETE FROM {} WHERE id=%s'), (ident,))

    @staticmethod
    def clear(db, table):
        db.execute(query(table, 'DELETE FROM {}'))

    @staticmethod
    def add_log(db, item):
        db.execute('INSERT INTO state_log(item_id,body) VALUES(%s,%s)',
                   (item['id'], Jsonb({'time': item['updatedAt'], 'state': item['state']})))

    @staticmethod
    def history(db, ident):
        rows = db.execute('SELECT body FROM state_log WHERE item_id=%s ORDER BY id DESC LIMIT 60', (ident,))
        return [r[0] for r in rows][::-1]
