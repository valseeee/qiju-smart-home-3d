"""Run the production FastAPI app outside Compose, using the same environment."""
import argparse
import uvicorn

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='栖居 FastAPI 服务')
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    uvicorn.run('backend.api:app', host='127.0.0.1', port=args.port)
