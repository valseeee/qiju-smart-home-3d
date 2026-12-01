"""HTTP boundary from the control layer to the device simulator."""
import os

import httpx

client = httpx.Client(base_url=os.getenv('QIJU_SIMULATOR_URL', 'http://127.0.0.1:8766'),
                      timeout=1.5, trust_env=False)


def execute(item, key, value, request_id):
    try:
        response = client.post('/commands', json={'deviceId': item['id'], 'requestId': request_id,
                               'connection': item['connection'], 'state': item['state'], 'key': key, 'value': value})
        response.raise_for_status()
        result = response.json()
        return result['status'], result['message'], result['state']
    except httpx.TimeoutException:
        return 'timeout', '设备服务响应超时，请重试。', item['state']
    except httpx.HTTPError:
        return 'failed', '设备模拟器暂时不可达，请检查服务后重试。', item['state']


def move(item, path, drain):
    response = client.post('/moves', json={'rotation': item['rotation'], 'battery': item['state']['battery'],
                                           'path': path, 'drain': drain})
    response.raise_for_status()
    pose = response.json()
    return {**item, 'x': pose['x'], 'y': pose['y'], 'rotation': pose['rotation'],
            'state': {**item['state'], 'battery': pose['battery']}}
