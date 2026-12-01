"""Optional local Ollama paraphrasing for commands outside the deterministic grammar."""
import json
import os
import re
import unicodedata

import httpx

from .rules import DEVICE_ALIASES

SCHEMA = {'type': 'object', 'properties': {'command': {'type': 'string'}},
          'required': ['command'], 'additionalProperties': False}
PROMPT = (
    '将用户明确提出的单个智能家居操作改写成简短中文指令，输出 JSON 的 command 字段。'
    '保留用户的房间、设备、动作和数值，不补充任何信息。'
    '支持的形式：打开客厅主灯、关闭卧室空调、把书房灯亮度调到40%、把卧室空调调到25度、把窗帘开合度调到50%。'
    '例如“劳驾点亮一下书房台灯”改写为“打开书房台灯”。'
    '如果是问题、假设、禁止、多条操作或意图不明，返回空字符串。'
)


def normalize(query):
    model = os.getenv('QIJU_OLLAMA_MODEL', '').strip()
    if not model or any(term in query for term in ('不要', '不想', '别', '如果', '然后', '同时', '并且', '是否', '？', '?')):
        return None
    endpoint = os.getenv('QIJU_OLLAMA_URL', 'http://127.0.0.1:11434').rstrip('/')
    try:
        with httpx.Client(timeout=httpx.Timeout(16, connect=.8), trust_env=False) as client:
            response = client.post(endpoint + '/api/chat', json={
                'model': model, 'stream': False, 'format': SCHEMA,
                'options': {'temperature': 0, 'num_predict': 64, 'num_ctx': 1024},
                'messages': [{'role': 'system', 'content': PROMPT}, {'role': 'user', 'content': query}]
            })
            response.raise_for_status()
            command = json.loads(response.json()['message']['content'])['command']
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return None
    if isinstance(command, str) and 0 < len(command.strip()) <= 80:
        return command.strip()
    return None


def matches_request(query, canonical, step, template):
    original = unicodedata.normalize('NFKC', query)
    device_names = {step['name'], template['name'], *DEVICE_ALIASES.get(template['id'], ())}
    if not any(name in original for name in device_names):
        return False
    if step['room'] in canonical and step['room'] not in original:
        return False
    if type(step['value']) in (int, float):
        numbers = re.findall(r'\d+(?:\.\d+)?', original)
        if numbers:
            return step['value'] in [float(number) for number in numbers]
        return bool(re.search('[零一二两三四五六七八九十百半]', original))
    return True
