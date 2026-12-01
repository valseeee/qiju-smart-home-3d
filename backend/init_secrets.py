"""Generate stable credentials in the private Compose volume on first use."""
import os
import secrets
from pathlib import Path

if __name__ == '__main__':
    directory = Path('/run/qiju')
    for filename in ('database', 'admin'):
        path = directory / filename
        if not path.exists():
            temp = directory / (filename + '.' + str(os.getpid()))
            temp.write_text(secrets.token_urlsafe(18), encoding='ascii')
            # The PostgreSQL container's unprivileged server also reads the database password.
            temp.chmod(0o444 if filename == 'database' else 0o400)
            temp.replace(path)
