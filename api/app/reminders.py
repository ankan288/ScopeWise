"""Run hourly on the application host to remind project owners once per link."""
from datetime import datetime, timedelta, timezone
from dotenv import load_dotenv

from . import storage, mail
from .contracts import ROOT


def run():
    until = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    with storage._connect() as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS reminders(token TEXT PRIMARY KEY)")
        reviews = conn.execute(
            """SELECT t.token, t.expires_at, p.title, u.email
               FROM portals t JOIN projects p ON p.id=t.project_id
               JOIN users u ON u.id=p.owner_id
               WHERE t.status='pending' AND t.expires_at<=?
               AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.token=t.token)""",
            (until,),
        ).fetchall()
    delivered = 0
    for review in reviews:
        token = (review["token"],)
        with storage._connect() as conn:
            if not conn.execute(
                """INSERT INTO reminders SELECT token FROM portals
                   WHERE token=? AND status='pending' ON CONFLICT(token) DO NOTHING""", token
            ).rowcount:
                continue
        if mail.deliver(review["email"], "ScopeWise review due soon",
                        f"{review['title']} is awaiting review until {review['expires_at']}. "
                        "Open Projects to follow up with the client."):
            delivered += 1
        else:
            with storage._connect() as conn:
                conn.execute("DELETE FROM reminders WHERE token=?", token)
    return delivered


if __name__ == "__main__":
    load_dotenv(ROOT / "api/.env")
    if not mail.configured():
        raise SystemExit("Configure SMTP first.")
    print("Owner reminders sent", run())
