"""Independent HTTP device simulator. No database or household rules."""
from itertools import pairwise
from math import atan2, degrees, dist
from typing import Any, Literal

from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title='栖居设备模拟器', docs_url=None, redoc_url=None)


class Command(BaseModel):
    deviceId: str
    requestId: str
    connection: Literal['online', 'offline', 'timeout']
    state: dict[str, Any]
    key: str
    value: Any


class Movement(BaseModel):
    rotation: float
    battery: float = Field(ge=0, le=100)
    path: list[tuple[float, float]] = Field(min_length=1, max_length=128)
    drain: float = Field(ge=0)


@app.get('/health')
def health():
    return {'status': 'ok'}


@app.post('/commands')
def execute(payload: Command):
    if payload.connection == 'offline':
        return {'status': 'failed', 'message': '设备离线。恢复连接后可重试。', 'state': payload.state}
    if payload.connection == 'timeout':
        return {'status': 'timeout', 'message': '设备响应超时。恢复模拟连接后可重试。', 'state': payload.state}
    return {'status': 'success', 'message': '模拟设备已通过 HTTP 确认',
            'state': {**payload.state, payload.key: payload.value}}


@app.post('/moves')
def move(payload: Movement):
    path = payload.path
    heading = payload.rotation
    if len(path) > 1:
        a, b = path[-2:]
        heading = round(degrees(atan2(b[1] - a[1], b[0] - a[0]))) % 360
    charge = max(0, payload.battery - payload.drain * sum(dist(a, b) for a, b in pairwise(path)))
    return {'x': path[-1][0], 'y': path[-1][1], 'rotation': heading, 'battery': round(charge, 3)}
