#!/bin/bash
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
port=4831
if test -f .env; then
 port=$(node --env-file=.env -p 'Number(process.env.PORT||4831)')
fi
url=http://127.0.0.1:$port
if curl -fsS "$url/api/me" 2>/dev/null | grep -q '"models"'; then
 open "$url"
 exit
fi
if ! command -v node || ! command -v mysqld || ! command -v mysql; then
 echo "请先安装 Node.js 24 与 MySQL 8.4 或更高版本"
 exit 1
fi
if ! test -d node_modules/@xyflow/react; then npm ci; fi
npm run build
( for i in {1..70}; do
 if curl -fsS "$url/api/me" >/dev/null 2>&1; then open "$url"; break; fi
 sleep 0.5
done ) &
npm run local
