import os
from pathlib import Path

from psycopg.conninfo import make_conninfo


def secret(name):
    value = os.environ.get(name)
    if value:
        return value
    path = os.environ.get(name + '_FILE')
    return Path(path).read_text(encoding='utf-8').strip() if path else None


def database_url():
    return os.getenv('DATABASE_URL') or make_conninfo(
        host=os.getenv('PGHOST', '127.0.0.1'), port=os.getenv('PGPORT', '5432'),
        dbname=os.getenv('PGDATABASE', 'qiju'), user=os.getenv('PGUSER', 'qiju'),
        password=secret('POSTGRES_PASSWORD'), connect_timeout=5)
