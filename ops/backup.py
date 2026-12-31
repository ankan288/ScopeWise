"""Nightly logical backup. Restore keys never enter the application or runner."""
from datetime import datetime, timezone
import os
from pathlib import Path
import re
import subprocess
import tempfile
import uuid

import boto3
import pyrage
from botocore.config import Config
from psycopg.conninfo import conninfo_to_dict


def export(url, recipient, store, bucket):
    db = conninfo_to_dict(url)
    if db.get("host") not in ("localhost", "127.0.0.1") and db.get("sslmode") not in (
        "require", "verify-ca", "verify-full"
    ):
        raise ValueError("TLS required for remote backups")
    # Keep credentials out of process arguments, logs and the encryption subprocess.
    pg = {"PATH": os.environ["PATH"], "PGCONNECT_TIMEOUT": "15"}
    for k in ("host", "port", "dbname", "user", "password", "sslmode", "channel_binding", "options"):
        if k in db:
            name = {"dbname": "DATABASE", "channel_binding": "CHANNELBINDING"}.get(k, k.upper())
            pg["PG" + name] = db[k]
    with tempfile.TemporaryDirectory() as tmp:
        raw, sealed = Path(tmp, "db.dump"), Path(tmp, "db.dump.age")
        key = pyrage.x25519.Recipient.from_str(recipient.strip())
        subprocess.run(["pg_dump", "-Fc", "--lock-wait-timeout=15s", "--no-owner", "--no-acl",
                        "--exclude-table-data=public.ai_jobs",
                        "--exclude-table-data=public.rate_events",
                        "--exclude-table-data=public.provider_circuits",
                        "--exclude-table-data=public.sessions",
                        "--exclude-table-data=public.password_resets", "-f", raw],
                       env=pg, check=True, timeout=900)
        contents = subprocess.check_output(["pg_restore", "--list", raw], env=pg, timeout=60)
        for table in ("users", "projects", "portals"):
            if ("TABLE DATA public " + table + " ").encode() not in contents:
                raise RuntimeError("Missing expected ScopeWise table")
        pyrage.encrypt_file(str(raw), str(sealed), [key])
        raw.unlink()
        stamp = datetime.now(timezone.utc).strftime("%Y/%m/%d/%H%M%S")
        path = f"scopewise-db/{stamp}-{uuid.uuid4().hex}.dump.age"
        store.upload_file(str(sealed), bucket, path)
        if store.head_object(Bucket=bucket, Key=path)["ContentLength"] != sealed.stat().st_size:
            raise RuntimeError("Backup size verification failed")
        print("Encrypted database backup verified:", path)


if __name__ == "__main__":
    env = os.environ
    account = env["BACKUP_R2_ACCOUNT_ID"]
    if not re.fullmatch("[0-9a-f]{32}", account):
        raise ValueError("Invalid R2 account ID")
    storage = boto3.client("s3", endpoint_url=f"https://{account}.r2.cloudflarestorage.com",
                           region_name="auto", aws_access_key_id=env["BACKUP_R2_ACCESS_KEY_ID"],
                           aws_secret_access_key=env["BACKUP_R2_SECRET_ACCESS_KEY"],
                           config=Config(signature_version="s3v4", connect_timeout=10, read_timeout=60))
    export(env["BACKUP_DATABASE_URL"], env["BACKUP_AGE_RECIPIENT"], storage, env["BACKUP_R2_BUCKET"])
