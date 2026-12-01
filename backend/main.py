import argparse
import os
import secrets
import webbrowser
from pathlib import Path
from .api import Server
from .service import Home
from .storage import ROOT,Store

def main():
    parser=argparse.ArgumentParser(description='栖居智能家居控制台')
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--blank',action='store_true',help='为新数据库创建空白户型')
    parser.add_argument('--database',type=Path,help='SQLite 数据文件路径')
    parser.add_argument('--open',action='store_true',help='启动后打开控制台')
    args=parser.parse_args()
    filename='blank.sqlite3' if args.blank else 'demo.sqlite3'
    path=args.database or ROOT/'data'/filename
    supplied=os.environ.get('QIJU_PASSWORD')
    password=supplied or secrets.token_urlsafe(9)
    home=Home(Store(path),blank=args.blank)
    with Server(args.port,home,password) as server:
        print(f'栖居智能家居  http://127.0.0.1:{server.server_port}',flush=True)
        print('登录口令由 QIJU_PASSWORD 提供。' if supplied else f'本次启动的登录口令  {password}',flush=True)
        print('按 Ctrl+C 停止服务。',flush=True)
        if args.open:
            webbrowser.open(f'http://127.0.0.1:{server.server_port}')
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__=='__main__':
    main()
