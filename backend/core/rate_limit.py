"""In-memory sliding-window rate limiter. Enough for one API process; no Redis needed."""

import math
import time
from collections import deque
from collections.abc import Callable

from backend.core.exceptions import ApiError


class SlidingWindowLimiter:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._hits: dict[tuple[str, str], tuple[float, deque[float]]] = {}
        self._next_sweep = 0.0

    def check(self, bucket: str, key: str, limit: int, window_seconds: float) -> None:
        """Record one hit, or raise 429 when the key already used its limit in the window."""
        now = self._clock()
        self._sweep(now)
        _, hits = self._hits.setdefault((bucket, key), (window_seconds, deque()))
        while hits and hits[0] <= now - window_seconds:
            hits.popleft()
        if len(hits) >= limit:
            retry_after = math.ceil(hits[0] + window_seconds - now)
            raise ApiError(
                429,
                "RATE_LIMITED",
                f"Too many requests. Try again in {retry_after} s.",
                {"Retry-After": str(retry_after)},
            )
        hits.append(now)

    def _sweep(self, now: float) -> None:
        if now < self._next_sweep:
            return
        self._next_sweep = now + 60
        self._hits = {k: (w, h) for k, (w, h) in self._hits.items() if h and h[-1] > now - w}

    def reset(self) -> None:
        self._hits.clear()


limiter = SlidingWindowLimiter()
