"""Process-local AI admission, retry hints and single-flight responses."""
import asyncio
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


def remaining(name):
    return max(0, cooldowns.get(name, 0) - time.monotonic())


def throttle(name, hint):
    delay = hint or (2 + random.random())
    cooldowns[name] = max(cooldowns.get(name, 0), time.monotonic() + delay)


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
