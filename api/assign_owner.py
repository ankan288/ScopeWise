"""Operator-only migration for verified, previously unowned projects."""
import argparse
from app.main import storage

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project")
    parser.add_argument("email")
    args = parser.parse_args()
    with storage._connect() as conn:
        result = conn.execute(
            """UPDATE projects SET owner_id=(SELECT id FROM users WHERE email=?)
               WHERE id=? AND owner_id IS NULL AND EXISTS(SELECT 1 FROM users WHERE email=?)""",
            (args.email.lower(), args.project, args.email.lower()),
        )
        if not result.rowcount:
            raise SystemExit("Check account and project. Already assigned projects are protected.")
