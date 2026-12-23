"""Single command-line entry point: `uv run aerotrace <command>`."""

import argparse
import os
import sys
from collections.abc import Callable

# Heavy imports stay inside the commands, so `aerotrace serve` starts fast and needs no PyTorch.


def _setup(args: argparse.Namespace) -> None:
    from aerotrace.db import migrate
    from aerotrace.seed import seed

    migrate()
    seed()


def _fetch(args: argparse.Namespace) -> None:
    from aerotrace.training import fetch

    fetch.fetch_text_models()
    fetch.fetch_data()


def _splits(args: argparse.Namespace) -> None:
    from aerotrace.training.splits import build_manifest

    print(f"{len(build_manifest())} images in the manifest")


def _tune(args: argparse.Namespace) -> None:
    from aerotrace.training import tune

    if args.what == "types":
        tune.run_types()
    else:
        tune.run()
        tune.run_rotation()


def _build(args: argparse.Namespace) -> None:
    from aerotrace.training.build import build

    build()


def _corpus(args: argparse.Namespace) -> None:
    from aerotrace.training.corpus import build_corpus

    build_corpus()


def _eval_vision(args: argparse.Namespace) -> None:
    from aerotrace.training import benchmark, drift_eval, gate_eval
    from aerotrace.training.evaluate import evaluate

    evaluate(args.split)
    if args.split == "val":
        gate_eval.run()
        drift_eval.run()
        benchmark.run()


def _eval_retrieval(args: argparse.Namespace) -> None:
    from aerotrace.retrieval.evaluate import evaluate

    evaluate()


def _eval_verifier(args: argparse.Namespace) -> None:
    from aerotrace.agent.verifier_eval import run

    run()


def _eval_prepare(args: argparse.Namespace) -> None:
    from aerotrace.evaluation.cases import prepare

    prepare()


def _eval_agent(args: argparse.Namespace) -> None:
    from aerotrace.evaluation.run import SEEDS, evaluate

    evaluate(SEEDS[: args.runs])


def _samples(args: argparse.Namespace) -> None:
    from aerotrace import samples

    if args.record:
        samples.record_samples()
    else:
        samples.make_samples()


def _site_data(args: argparse.Namespace) -> None:
    from aerotrace.site_data import export

    export()


def _load_test(args: argparse.Namespace) -> None:
    from aerotrace.load_test import run

    run(args.url, args.container)


def _report(args: argparse.Namespace) -> None:
    """Everything except the final test photos and the load test, then the tables."""
    args.split, args.runs = "val", 3
    for step in (_eval_vision, _eval_retrieval, _eval_verifier, _eval_agent, _tables):
        step(args)


def _tables(args: argparse.Namespace) -> None:
    from aerotrace.readme import write_tables

    write_tables()


def _gate(args: argparse.Namespace) -> None:
    from aerotrace.evaluation.run import gate

    if problems := gate():
        raise SystemExit("Blocked by the evaluation gate:\n- " + "\n- ".join(problems))
    print("The evaluation gate passed.")


def _mcp(args: argparse.Namespace) -> None:
    from aerotrace.agent.mcp_server import main

    main()


def _serve(args: argparse.Namespace) -> None:
    import uvicorn

    uvicorn.run(
        "aerotrace.api.app:create_app",
        factory=True,
        host=args.host,
        port=args.port,
        log_config=None,
        access_log=False,
    )


COMMANDS: dict[str, tuple[Callable[[argparse.Namespace], None], str]] = {
    "serve": (_serve, "start the web application"),
    "setup": (_setup, "create the database tables and load the demo data"),
    "mcp": (_mcp, "run the MCP tool server over standard input and output"),
    "fetch": (_fetch, "download the public data and text models (checked by hash)"),
    "splits": (_splits, "write the image split manifest"),
    "tune": (_tune, "compare vision settings on the validation split (needs a GPU)"),
    "build": (_build, "build the vision release from evals/configs/vision.json"),
    "corpus": (_corpus, "parse and embed the engineering documents"),
    "samples": (_samples, "copy the sample photos, or record live agent runs for them"),
    "site-data": (_site_data, "write the recorded cases for the public homepage and demo"),
    "eval-vision": (_eval_vision, "vision and uncertainty results for one split"),
    "eval-retrieval": (_eval_retrieval, "compare the search modes"),
    "eval-verifier": (_eval_verifier, "compare the claim checker with labelled pairs"),
    "eval-prepare": (_eval_prepare, "freeze vision findings and write the agent cases"),
    "eval-agent": (_eval_agent, "compare the four agent systems live and record every output"),
    "report": (_report, "run every evaluation except the final test, then write the tables"),
    "load-test": (_load_test, "measure a running server"),
    "tables": (_tables, "write the result tables in README.md and docs from the reports"),
    "gate": (_gate, "score the recorded agent outputs with today's code, for CI"),
}


def full_speed() -> None:
    """Windows slows down programs without a window to save power, by half or more here."""
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class Throttling(ctypes.Structure):
            _fields_ = (
                ("version", wintypes.ULONG),
                ("control", wintypes.ULONG),
                ("state", wintypes.ULONG),
            )

        kernel = ctypes.WinDLL("kernel32")
        kernel.GetCurrentProcess.restype = wintypes.HANDLE
        off = Throttling(1, 1, 0)  # control execution speed: do not throttle
        process = wintypes.HANDLE(kernel.GetCurrentProcess())
        kernel.SetProcessInformation(process, 4, ctypes.byref(off), ctypes.sizeof(off))


def main() -> None:
    full_speed()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to a legacy code page
    parser = argparse.ArgumentParser(prog="aerotrace")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, (_, text) in COMMANDS.items():
        command = commands.add_parser(name, help=text)
        if name == "serve":
            command.add_argument("--host", default="127.0.0.1")
            command.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")))
        if name == "eval-agent":
            command.add_argument("--runs", type=int, choices=[1, 2, 3], default=3)
        if name == "samples":
            command.add_argument("--record", action="store_true")
        if name == "load-test":
            command.add_argument("--url", default="http://127.0.0.1:8000")
            command.add_argument(
                "--container", help="also report the peak memory of this container"
            )
        if name == "tune":
            command.add_argument(
                "what", choices=["detector", "types"], nargs="?", default="detector"
            )
        if name == "eval-vision":
            command.add_argument("split", choices=["val", "test"])
    args = parser.parse_args()
    COMMANDS[args.command][0](args)
