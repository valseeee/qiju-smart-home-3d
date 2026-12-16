"""FastAPI's HTTP/WebSocket boundary. Domain actions run in its thread pool."""
import asyncio
import hmac
import json
import os
import secrets
import threading
import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .backup import LIMIT
from .control import Problem
from .service import Home, uid
from .settings import database_url, secret
from .storage import ROOT, Store


class Sessions:
    def __init__(self, password):
        self.password = password.encode()
        self.sessions = {}
        self.failures = 0
        self.retry_at = 0
        self.lock = threading.Lock()

    def login(self, username, supplied):
        now = time.monotonic()
        with self.lock:
            if now < self.retry_at:
                raise Problem('尝试次数过多，请稍后重试。', 429)
            if username != 'admin' or not isinstance(supplied, str) or not hmac.compare_digest(supplied.encode(), self.password):
                self.failures += 1
                if self.failures >= 5:
                    self.failures = 0
                    self.retry_at = now + 15
                raise Problem('账号或密码不正确。', 401)
            self.failures = 0
            self.sessions = {key: expiry for key, expiry in self.sessions.items() if expiry > now}
            token = secrets.token_urlsafe(32)
            self.sessions[token] = now + 43200
            return token

    def valid(self, token):
        with self.lock:
            return self.sessions.get(token, 0) > time.monotonic()

    def logout(self, token):
        with self.lock:
            self.sessions.pop(token, None)


@asynccontextmanager
async def lifespan(app):
    loop = asyncio.get_running_loop()
    app.state.listeners = set()
    def announce():
        for listener in app.state.listeners:
            listener.set()
    store = Store(database_url(), lambda: loop.call_soon_threadsafe(announce))
    app.state.home = Home(store, blank=os.getenv('QIJU_SEED') == 'blank')
    password = secret('QIJU_PASSWORD')
    if not password:
        password = secrets.token_urlsafe(12)
        print('栖居本次登录口令  ' + password, flush=True)
    app.state.sessions = Sessions(password)
    yield


app = FastAPI(title='栖居智能家居', version='1.0.0', lifespan=lifespan,
              docs_url=None, redoc_url=None)


def same_origin(connection):
    origin = connection.headers.get('origin')
    return not origin or origin in ('http://' + connection.headers.get('host', ''),
                                    'https://' + connection.headers.get('host', ''))


@app.middleware('http')
async def protect(request: Request, call_next):
    if not same_origin(request) or request.url.hostname not in ('localhost', '127.0.0.1', '::1'):
        return JSONResponse({'message': '请从本地工作台访问。'}, status_code=403)
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Referrer-Policy'] = 'same-origin'
    response.headers['X-Frame-Options'] = 'DENY'
    if request.url.path.startswith('/api'):
        response.headers['Cache-Control'] = 'no-store'
    return response


@app.exception_handler(Problem)
async def handle_problem(request, exc):
    return JSONResponse({'message': str(exc)}, status_code=exc.status)


async def payload(request: Request):
    if request.headers.get('content-type', '').split(';')[0] != 'application/json':
        raise Problem('请提交 JSON 数据。', 415)
    limit = LIMIT if '/backups/' in request.url.path or request.url.path=='/api/items/import' else 262144
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > limit:
            raise Problem('提交的数据过大。', 413)
        raw.extend(chunk)
    try:
        data = json.loads(raw, parse_constant=lambda value: None)
    except (ValueError, UnicodeDecodeError):
        raise Problem('JSON 格式无效。')
    if not isinstance(data, dict):
        raise Problem('请求正文须为 JSON 对象。')
    return data


Data = Annotated[dict, Depends(payload)]


def require_session(request: Request):
    if not request.app.state.sessions.valid(request.cookies.get('qiju')):
        raise Problem('请先登录。', 401)


def get_home(request: Request):
    return request.app.state.home


House = Annotated[Home, Depends(get_home)]
api = APIRouter(prefix='/api', dependencies=[Depends(require_session)])


@app.get('/api/health')
def health():
    return {'status': 'ok'}


@app.get('/api/session')
def session_status(request: Request):
    return {'authenticated': request.app.state.sessions.valid(request.cookies.get('qiju'))}


@app.post('/api/login')
def login(request: Request, response: Response, p: Data):
    token = request.app.state.sessions.login(p.get('username'),p.get('password'))
    response.set_cookie('qiju', token, httponly=True, samesite='strict', max_age=43200)
    return {'ok': True}


@api.post('/logout')
async def logout(request: Request, response: Response):
    request.app.state.sessions.logout(request.cookies.get('qiju'))
    response.delete_cookie('qiju', httponly=True, samesite='strict')
    for listener in request.app.state.listeners:
        listener.set()
    return {'ok': True}


@api.get('/home')
def snapshot(h: House):
    return h.snapshot()

@api.get('/showcase')
def showcase(h: House):
    return h.backup.showcase()

@api.post('/showcase/preview')
def preview_showcase(h: House):
    return h.backup.showcase(prepare=True)


@api.post('/rooms')
def new_room(h: House, p: Data):
    return h.room(p)


@api.patch('/rooms/{ident}')
def edit_room(ident: str, h: House, p: Data):
    return h.room(p, ident)


@api.post('/walls')
def new_wall(h: House, p: Data):
    return h.wall(p)


@api.patch('/walls/{ident}')
def edit_wall(ident: str, h: House, p: Data):
    return h.wall(p, ident)


@api.post('/items/import')
def import_items(h: House, p: Data):
    return h.import_items(p)


@api.post('/items')
def new_item(h: House, p: Data):
    return h.save_item(p)


@api.patch('/items/{ident}')
def edit_item(ident: str, h: House, p: Data):
    return h.save_item(p, ident)


@api.post('/items/{ident}/commands')
def command(ident: str, h: House, p: Data):
    return h.command(ident, p)


@api.get('/items/{ident}/history')
def history(ident: str, h: House):
    return h.history(ident)


@api.delete('/{group}/{ident}')
def remove(group: Literal['rooms','walls','items'], ident: str, h: House):
    return h.remove(group[:-1], ident)


@api.get('/scenes/{ident}/preview')
def scene_preview(ident: str, h: House):
    return h.scene_preview(ident)


@api.post('/scenes/{ident}/runs')
def run_scene(ident: str, h: House, p: Data):
    return h.start_scene(ident, p.get('previewToken'))


@api.post('/scene-runs/{ident}/cancel')
def cancel_scene(ident: str, h: House):
    return h.cancel_scene(ident)


@api.post('/scene-runs/{ident}/revert')
def revert_scene_run(ident: str, h: House):
    return h.revert_scene_run(ident)


@api.post('/scenes')
def new_scene(h: House, p: Data):
    return h.scene_config(uid(), p)


@api.put('/scenes/{ident}')
def edit_scene(ident: str, h: House, p: Data):
    return h.scene_config(ident, p)


@api.put('/environment')
def environment(h: House, p: Data):
    return h.environment(p)


@api.post('/cleaning/{action}')
def cleaning(action: Literal['preview','start','pause','resume','return','recharge','stop'], h: House, p: Data):
    if action == 'preview':
        return h.cleaning.preview(p)
    if action == 'start':
        return h.cleaning.start(p)
    return h.cleaning.control(action, p)


@api.put('/assistant/preferences')
def preferences(h: House, p: Data):
    return h.assistant.save_profile(p)


@api.post('/assistant/suggestions')
def suggestions(h: House, p: Data):
    return h.assistant.suggestions(p)


@api.post('/language/{action}')
def language(action: Literal['preview','execute'], h: House, p: Data):
    return h.language(p, action == 'execute')


@api.get('/backups/export')
def export_backup(h: House):
    return h.backup.export()


@api.post('/backups/preview')
def backup_preview(h: House, p: Data):
    return h.backup.preview(p)


@api.post('/backups/undo-preview')
def undo_preview(h: House):
    return h.backup.preview(undo=True)


@api.post('/backups/{action}')
def restore(action: Literal['restore','undo'], h: House, p: Data):
    return h.backup.restore(p, undo=action == 'undo')


@app.websocket('/ws/state')
async def state(ws: WebSocket):
    app_state = ws.app.state
    token = ws.cookies.get('qiju')
    if (not same_origin(ws) or ws.url.hostname not in ('localhost','127.0.0.1','::1')
            or not app_state.sessions.valid(token)):
        await ws.close(code=1008)
        return
    await ws.accept()
    changed = asyncio.Event()
    app_state.listeners.add(changed)
    changed.set()
    try:
        while app_state.sessions.valid(token):
            # Set during a snapshot read means another committed snapshot will be sent.
            try:
                await asyncio.wait_for(changed.wait(), timeout=12)
            except asyncio.TimeoutError:
                await ws.send_json({'type': 'ping'})
                continue
            changed.clear()
            home = await run_in_threadpool(app_state.home.snapshot)
            if app_state.sessions.valid(token):
                await ws.send_json({'type': 'state', 'home': home})
        await ws.close(code=1008)
    except (WebSocketDisconnect, OSError):
        pass
    finally:
        app_state.listeners.discard(changed)


app.include_router(api)
dist = ROOT / 'frontend' / 'dist'
if dist.is_dir():
    app.mount('/', StaticFiles(directory=dist, html=True), name='workbench')
