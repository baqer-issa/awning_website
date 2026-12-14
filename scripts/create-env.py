#!/usr/bin/env python3
"""Create new local-only credentials without printing or replacing existing secrets."""
import argparse
import os
from pathlib import Path
import secrets
import re

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, default=Path('.env'))
parser.add_argument('--port', type=int, default=8080)
parser.add_argument('--database', default='shadecraft')
args = parser.parse_args()
if not 1 <= args.port <= 65535:
    parser.error('port must be between 1 and 65535')
if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_]{0,63}', args.database):
    parser.error('database must start with a letter and contain at most 64 ASCII letters, digits or underscores')
content = '\n'.join([
    f'MYSQL_DATABASE={args.database}',
    f'MYSQL_ROOT_PASSWORD={secrets.token_hex(32)}',
    f'INVENTORY_DB_PASSWORD={secrets.token_hex(32)}',
    f'ORDERS_DB_PASSWORD={secrets.token_hex(32)}',
    f'GATEWAY_PORT={args.port}',
    '',
])
try:
    fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
except FileExistsError:
    parser.error(f'{args.output} already exists; refusing to overwrite it')
with os.fdopen(fd, 'w') as stream:
    stream.write(content)
print(f'Created {args.output} with mode 0600; credentials were not printed.')
