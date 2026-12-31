"""Optional separate AI worker: python -m app.worker (from api/)."""
import asyncio
from .job_queue import worker_loop
from .main import execute_job

if __name__ == "__main__":
    asyncio.run(worker_loop(execute_job))
