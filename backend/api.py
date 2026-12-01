"""Local HTTP presentation boundary."""
import hmac
import json
import mimetypes
import secrets
import time
from http import HTTPStatus
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from .backup import LIMIT as BACKUP_LIMIT
from .control import Problem
from .service import uid
from .storage import ROOT

STATIC={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/plan.js':'plan.js',
        '/views.js':'views.js','/ui.js':'ui.js','/cleaning.js':'cleaning.js',
        '/assistant.js':'assistant.js','/backup.js':'backup.js'}
LIFETIME=43200

class Server(ThreadingHTTPServer):
    def __init__(self, port, home, password):
        super().__init__(('127.0.0.1',port),Handler)
        self.home=home
        self.password=password.encode('utf-8')
        self.sessions={}
        self.bad_attempts=0
        self.retry_at=0

class Handler(BaseHTTPRequestHandler):
    def response(self, status, body, content='application/json; charset=utf-8', headers=None):
        if isinstance(body,(dict,list)):
            body=json.dumps(body,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',content)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','same-origin')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
        for key,value in (headers or {}).items():
            self.send_header(key,value)
        self.end_headers()
        self.wfile.write(body)

    def body(self,limit=262144):
        if self.headers.get_content_type()!='application/json':
            raise Problem('请求须使用 JSON。',415)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=limit:
                raise Problem(f'请求体须为有效 JSON 且不超过 {limit//1024} KiB。',413)
            data=json.loads(self.rfile.read(length),parse_constant=lambda _: None)
        except (ValueError,UnicodeError) as exc:
            raise Problem('请求 JSON 格式无效。') from exc
        if not isinstance(data,dict):
            raise Problem('请求数据须为 JSON 对象。')
        return data

    def session(self):
        try:
            cookie=SimpleCookie(self.headers.get('Cookie',''))
            return cookie['qiju'].value if 'qiju' in cookie else ''
        except CookieError:
            return ''

    def stream(self,token):
        store=self.server.home.store
        self.send_response(HTTPStatus.OK)
        self.send_header('Content-Type','text/event-stream; charset=utf-8')
        self.send_header('Cache-Control','no-cache')
        self.end_headers()
        revision=-1
        end=time.monotonic()+60
        while time.monotonic()<end and self.server.sessions.get(token,0)>time.time():
            next_revision=store.wait(revision,12)
            frame=f'data: {next_revision}\n\n' if next_revision!=revision else ': keepalive\n\n'
            revision=next_revision
            self.wfile.write(frame.encode())
            self.wfile.flush()

    def dispatch(self):
        server=self.server
        home=server.home
        path=urlsplit(self.path).path.rstrip('/') or '/'
        verb=self.command
        port=server.server_port
        allowed={f'127.0.0.1:{port}',f'localhost:{port}'}
        host=self.headers.get('Host')
        if host not in allowed:
            raise Problem('请通过 127.0.0.1 或 localhost 访问。',403)
        origin=self.headers.get('Origin')
        if origin and origin!=f'http://{host}':
            raise Problem('此操作需在本地控制台发起。',403)
        if verb=='GET' and path in STATIC:
            file=ROOT/'frontend'/STATIC[path]
            mime=mimetypes.guess_type(file.name)[0] or 'text/plain'
            self.response(200,file.read_bytes(),mime+'; charset=utf-8')
            return
        if verb=='POST' and path=='/api/login':
            values=self.body()
            supplied=values.get('password')
            if not isinstance(supplied,str) or len(supplied)>300:
                raise Problem('请输入启动窗口显示的口令。',401)
            now=time.time()
            with home.lock:
                if server.retry_at>now:
                    raise Problem('尝试次数过多，请等待 15 秒再试。',429)
                if not hmac.compare_digest(supplied.encode(),server.password):
                    server.bad_attempts+=1
                    if server.bad_attempts>=5:
                        server.bad_attempts=0
                        server.retry_at=now+15
                    raise Problem('口令错误，请查看启动窗口。',401)
                server.bad_attempts=0
                server.sessions={k:v for k,v in server.sessions.items() if v>now}
                token=secrets.token_urlsafe(32)
                server.sessions[token]=now+LIFETIME
            self.response(200,{'ok':True},headers={'Set-Cookie':f'qiju={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={LIFETIME}'})
            return
        token=self.session()
        if server.sessions.get(token,0)<=time.time():
            raise Problem('请先登录。',401)
        if verb=='POST' and path=='/api/logout':
            server.sessions.pop(token,None)
            self.response(200,{'ok':True},headers={'Set-Cookie':'qiju=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'})
            return
        if verb=='GET' and path=='/api/events':
            return self.stream(token)
        if verb=='GET' and path=='/api/home':
            return self.response(200,home.snapshot())
        parts=path.strip('/').split('/')
        if len(parts)<2 or parts[0]!='api':
            raise Problem('接口不存在。',404)
        group=parts[1]
        ident=parts[2] if len(parts)>=3 else None
        sub=parts[3] if len(parts)==4 else None
        if len(parts)>4:
            raise Problem('接口不存在。',404)
        result=None
        if (verb,group,ident)==('POST','rooms',None):
            result=home.room(self.body())
        elif ident and not sub and (verb,group)==('PATCH','rooms'):
            result=home.room(self.body(),ident)
        elif (verb,group,ident)==('POST','walls',None):
            result=home.wall(self.body())
        elif (verb,group,ident)==('POST','items','import') and not sub:
            result=home.import_items(self.body())
        elif (verb,group,ident)==('POST','items',None):
            result=home.save_item(self.body())
        elif ident and not sub and (verb,group)==('PATCH','items'):
            result=home.save_item(self.body(),ident)
        elif ident and not sub and verb=='DELETE' and group in ('items','walls','rooms'):
            result=home.remove(group[:-1],ident)
        elif ident and (verb,group,sub)==('POST','items','commands'):
            result=home.command(ident,self.body())
        elif ident and (verb,group,sub)==('GET','items','history'):
            result=home.history(ident)
        elif ident and (verb,group,sub)==('GET','scenes','preview'):
            result=home.scene_preview(ident)
        elif ident and (verb,group,sub)==('POST','scenes','runs'):
            payload=self.body() if self.headers.get('Content-Length') not in (None,'0') else {}
            result=home.start_scene(ident,payload.get('previewToken'))
        elif ident and not sub and (verb,group)==('PUT','scenes'):
            result=home.scene_config(ident,self.body())
        elif (verb,group,ident)==('POST','scenes',None):
            result=home.scene_config(uid(),self.body())
        elif (verb,group,ident)==('PUT','environment',None):
            result=home.environment(self.body())
        elif verb=='POST' and group=='cleaning' and not sub:
            if ident=='preview':
                result=home.cleaning.preview(self.body())
            elif ident=='start':
                result=home.cleaning.start(self.body())
            elif ident in ('pause','resume','return','recharge','stop'):
                result=home.cleaning.control(ident,self.body())
        elif verb=='POST' and group=='scene-runs' and ident and sub=='cancel':
            result=home.cancel_scene(ident)
        elif not sub and group=='assistant':
            if verb=='PUT' and ident=='preferences':
                result=home.assistant.save_profile(self.body())
            elif verb=='POST' and ident=='suggestions':
                result=home.assistant.suggestions(self.body())
        elif not sub and group=='backups':
            if verb=='GET' and ident=='export':
                result=home.backup.export()
            elif verb=='POST' and ident=='preview':
                result=home.backup.preview(self.body(BACKUP_LIMIT))
            elif verb=='POST' and ident=='restore':
                result=home.backup.restore(self.body(BACKUP_LIMIT))
            elif verb=='POST' and ident=='undo-preview':
                result=home.backup.preview(undo=True)
            elif verb=='POST' and ident=='undo':
                result=home.backup.restore(self.body(),undo=True)
        elif verb=='POST' and group=='language' and ident in ('preview','execute') and not sub:
            result=home.language(self.body(),ident=='execute')
        if result is None:
            raise Problem('接口不存在。',404)
        self.response(200,result)

    def handle_request(self):
        try:
            self.dispatch()
        except Problem as exc:
            self.response(exc.status,{'message':str(exc)})
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            return
        except Exception:
            import traceback
            traceback.print_exc()
            self.response(500,{'message':'服务暂时无法完成操作。请刷新状态后重试。'})

    do_GET=do_POST=do_PUT=do_PATCH=do_DELETE=handle_request

    def log_request(self, code='-', size='-'):
        if str(code).startswith('5'):
            super().log_request(code,size)
