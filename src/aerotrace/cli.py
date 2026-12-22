"""Single command-line entry point: `uv run aerotrace <command>`."""

import argparse


def main() -> None:
    parser = argparse.ArgumentParser(prog="aerotrace")
    commands = parser.add_subparsers(dest="command", required=True)
    serve = commands.add_parser("serve", help="start the web application")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    if args.command == "serve":
        import uvicorn

        uvicorn.run("aerotrace.api.app:create_app", factory=True, host=args.host, port=args.port)
