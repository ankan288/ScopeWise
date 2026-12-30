"""Import a current SQLite backup into an empty PostgreSQL database."""
import argparse
import os
import sqlite3
from pathlib import Path
from contextlib import closing
from psycopg import sql
from app import postgres


def migrate(source: Path, url: str):
    tables = ("users", "projects", "portals", "reminders", "attachments")
    postgres.initialize(url)
    with closing(sqlite3.connect(source.resolve(strict=True).as_uri()+"?mode=ro", uri=True)) as src, postgres.open_db(url) as db:
        src.execute("BEGIN")
        db.execute("LOCK TABLE users, projects, portals, reminders, attachments IN EXCLUSIVE MODE")
        for name in tables:
            table = sql.Identifier(name)
            if db.execute(sql.SQL("SELECT 1 FROM {} LIMIT 1").format(table)).fetchone():
                raise ValueError("Target must be empty. No data imported.")
            if name in ("reminders", "attachments") and not src.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
            ).fetchone():
                continue
            columns = [col.name for col in db.execute(
                sql.SQL("SELECT * FROM {} LIMIT 0").format(table)
            ).description]
            rows = src.execute(f"SELECT {','.join(columns)} FROM {name}")
            insert = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
                table, sql.SQL(",").join(map(sql.Identifier, columns)),
                sql.SQL(",").join(sql.Placeholder() for _ in columns))
            with db.cursor() as cur:
                cur.executemany(insert, rows)


if __name__ == "__main__":
    from dotenv import load_dotenv
    load_dotenv()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup", type=Path)
    args = parser.parse_args()
    migrate(args.backup, os.environ["DATABASE_URL"])
    print("Imported workspace records. Sign in again.")
