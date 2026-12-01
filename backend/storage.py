"""SQLite repository and committed change notifications."""
import json
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TABLES = {'room','wall','item','command','scene_run','setting','cleaning','backup'}

def read_config(name):
    return json.loads((ROOT / 'config' / (name + '.json')).read_text(encoding='utf-8'))

class Store:
    def __init__(self, path):
        self.condition = threading.Condition()
        self.revision = 0
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        with self.transaction() as db:
            db.executescript((ROOT / 'sql' / 'schema.sql').read_text(encoding='utf-8'))

    @contextmanager
    def transaction(self, write=False):
        conn = sqlite3.connect(self.path, timeout=8)
        try:
            conn.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
            yield conn
            conn.commit()
        finally:
            conn.close()
        if write:
            with self.condition:
                self.revision += 1
                self.condition.notify_all()

    def wait(self, revision, timeout):
        with self.condition:
            self.condition.wait_for(lambda: self.revision != revision, timeout)
            return self.revision

    @staticmethod
    def all(db, table):
        assert table in TABLES
        return [json.loads(row[0]) for row in db.execute(f'SELECT body FROM {table} ORDER BY rowid')]

    @staticmethod
    def recent(db, table, limit):
        assert table in TABLES
        rows = db.execute(f'SELECT body FROM {table} ORDER BY rowid DESC LIMIT ?',(limit,))
        return [json.loads(row[0]) for row in rows]

    @staticmethod
    def get(db, table, ident):
        assert table in TABLES
        row = db.execute(f'SELECT body FROM {table} WHERE id=?',(ident,)).fetchone()
        return json.loads(row[0]) if row else None

    @staticmethod
    def put(db, table, obj):
        assert table in TABLES
        db.execute(f'INSERT INTO {table}(id,body) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',
                   (obj['id'], json.dumps(obj, ensure_ascii=False, allow_nan=False)))

    @staticmethod
    def remove(db, table, ident):
        assert table in TABLES
        db.execute(f'DELETE FROM {table} WHERE id=?',(ident,))

    @staticmethod
    def clear(db, table):
        assert table in TABLES
        db.execute(f'DELETE FROM {table}')

    @staticmethod
    def add_log(db, item):
        log = {'time':item['updatedAt'],'state':item['state']}
        db.execute('INSERT INTO state_log(item_id,body) VALUES(?,?)',
                   (item['id'],json.dumps(log,ensure_ascii=False,allow_nan=False)))

    @staticmethod
    def history(db, ident):
        rows = db.execute('SELECT body FROM state_log WHERE item_id=? ORDER BY id DESC LIMIT 60',(ident,))
        return [json.loads(row[0]) for row in rows][::-1]
