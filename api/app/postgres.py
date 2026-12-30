"""PostgreSQL transport for ScopeWise's parameterized storage queries."""
from functools import lru_cache
from pathlib import Path
import psycopg
from psycopg.rows import dict_row
from psycopg.conninfo import conninfo_to_dict


def open_db(url):
    config = conninfo_to_dict(url)
    if config.get("host", "").endswith(".neon.tech") and config.get("sslmode") not in (
        "require", "verify-ca", "verify-full"
    ):
        raise psycopg.OperationalError("Neon requires TLS")
    return psycopg.connect(url, row_factory=dict_row, prepare_threshold=None, connect_timeout=8)


@lru_cache(maxsize=4)
def initialize(url):
    with open_db(url) as db:
        db.execute("SELECT pg_advisory_xact_lock(726001)")
        db.execute(Path(__file__).with_name("schema.sql").read_text())
        db.execute(Path(__file__).with_name("reliability_schema.sql").read_text())


class Postgres:
    def __init__(self, url):
        initialize(url)
        self.db = open_db(url)

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return self.db.__exit__(*args)

    def commit(self):
        self.db.commit()

    def execute(self, sql, params=()):
        # Existing storage SQL uses question marks exclusively as bind parameters.
        if sql == "BEGIN IMMEDIATE":
            # Serialize read-modify-write operations just as in single-writer SQLite.
            return self.db.execute("SELECT pg_advisory_xact_lock(726002)")
        return self.db.execute(sql.replace("?", "%s"), params)
