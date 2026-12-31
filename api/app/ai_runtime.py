"""Provider circuit breakers, retry hints, and process-local single-flight caching."""
import asyncio
from contextlib import contextmanager
from . import reliability
import hashlib
import json
import logging
import math
import random
import time
from collections import OrderedDict
from datetime import timezone
from email.utils import parsedate_to_datetime
from dataclasses import dataclass

log = logging.getLogger("uvicorn.error")
cooldowns = {}
_circuits = {}
FAILURE_THRESHOLD = 3
OPEN_SECONDS = 30
PROBE_SECONDS = 30
_cache = OrderedDict()
_pending = {}
TTL = 90
CAPACITY = 128


def retry_delay(headers, details=None):
    """Parse HTTP delta seconds/dates and Google RetryInfo without logging bodies."""
    value = (headers or {}).get("retry-after") or (headers or {}).get("Retry-After")
    hints = []
    if value:
        try:
            hints.append(float(value))
        except (TypeError, ValueError):
            try:
                date = parsedate_to_datetime(str(value))
                if date.tzinfo is None:
                    date = date.replace(tzinfo=timezone.utc)
                hints.append(date.timestamp() - time.time())
            except (ValueError, TypeError, OverflowError, OSError):
                pass
    if isinstance(details, dict):
        error = details.get("error", details)
        rows = error.get("details") if isinstance(error, dict) else None
        for row in rows if isinstance(rows, list) else []:
            if isinstance(row, dict) and "retryDelay" in row:
                try:
                    hints.append(float(str(row["retryDelay"]).removesuffix("s")))
                except ValueError:
                    pass
    return max((n for n in hints if math.isfinite(n) and n > 0), default=None)


@contextmanager
def circuit(name):
    if reliability.distributed():
        with reliability.circuit_state(name) as state:
            yield state, time.time()
    else:
        state = _circuits.setdefault(name, dict(failures=0, open_until=0, probe_until=0, generation=0))
        yield state, time.monotonic()


def remaining(name):
    if reliability.distributed():
        return reliability.circuit_wait(name)
    with circuit(name) as (state, now):
        return max(0, state["open_until"]-now, state["probe_until"]-now,
                   cooldowns.get(name, 0)-now)


def admit(name):
    """Only one half-open probe; stale in-flight replies cannot reset the breaker."""
    with circuit(name) as (state, now):
        wait = max(0, state["open_until"]-now, state["probe_until"]-now,
                   0 if reliability.distributed() else cooldowns.get(name, 0)-now)
        if wait:
            return None, wait
        if state["open_until"]:
            state["generation"] += 1
            state["probe_until"] = now+PROBE_SECONDS
        return state["generation"], 0


def outcome(name, generation, kind, hint=None):
    with circuit(name) as (state, now):
        if state["generation"] != generation:
            return
        probing = bool(state["probe_until"])
        if kind == "success":
            state.update(failures=0,open_until=0,probe_until=0)
        elif kind == "throttled":
            delay = min(hint or (2 + random.random()), 86400)
            state.update(open_until=now+delay, probe_until=0, generation=generation+1)
        elif kind == "failure":
            state["failures"] += 1
            if probing or state["failures"] >= FAILURE_THRESHOLD:
                state.update(open_until=now+OPEN_SECONDS, probe_until=0, generation=generation+1)
        elif probing:
            # Cancelled or non-transient errors do not leave a probe stuck.
            state.update(open_until=now+1,probe_until=0,generation=generation+1)


async def coordinated(fn, *args):
    if reliability.distributed():
        return await asyncio.to_thread(fn, *args)
    return fn(*args)


def throttle(name, hint):
    # Retained for callers/tests of the original cooldown API.
    with circuit(name) as (state, now):
        state["open_until"] = max(state["open_until"], now+min(hint or (2+random.random()),86400))
        state["generation"] += 1
        state["probe_until"] = 0


@dataclass
class Flight:
    task: asyncio.Task
    waiters: int = 0


def expire(key, deadline):
    if key in _cache and _cache[key][0] == deadline:
        del _cache[key]


async def shared(uid, operation, data, run):
    # Request IDs are per HTTP call. Include all other inputs, including version.
    raw = json.dumps(data.model_dump(mode="json", exclude={"request_id"}), sort_keys=True)
    key = (uid, operation, hashlib.sha256(raw.encode()).digest())
    update = {"request_id": data.request_id} if hasattr(data, "request_id") else {}
    if key in _cache and _cache[key][0] > time.monotonic():
        log.info("ai operation=%s cache=hit", operation)
        return _cache[key][1].model_copy(deep=True, update=update)

    async def compute():
        result = await run()
        if getattr(result, "mode", None) != "heuristic":
            deadline = time.monotonic() + TTL
            _cache[key] = (deadline, result)
            asyncio.get_running_loop().call_later(TTL, expire, key, deadline)
            if len(_cache) > CAPACITY:
                _cache.popitem(last=False)
        return result

    # Single event loop per worker. One cancelled HTTP request must not
    # cancel work still needed by another caller.
    flight = _pending.get(key)
    if flight is None:
        flight = _pending[key] = Flight(asyncio.create_task(compute()))
    else:
        log.info("ai operation=%s cache=joined", operation)
    flight.waiters += 1
    try:
        result = await asyncio.shield(flight.task)
        return result.model_copy(deep=True, update=update)
    finally:
        flight.waiters -= 1
        if not flight.waiters:
            del _pending[key]
            if not flight.task.done():
                flight.task.cancel()
                await asyncio.gather(flight.task, return_exceptions=True)
