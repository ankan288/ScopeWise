"""Private project attachments. Review grants never authorize original files."""
import base64
import binascii
import os
import secrets
from urllib.parse import quote

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import Field

from . import security, storage
from .telemetry import enabled
from .contracts import Model

router = APIRouter(prefix="/v1/projects/{project_id}/files")
SETTINGS = ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET")
TYPES = {"docx","pdf","txt","eml","png","jpg","jpeg","wav","mp3","ogg"}


def valid_magic_bytes(ext: str, raw: bytes) -> bool:
    """Verify file header bytes match the declared extension."""
    if ext == "pdf":
        return raw.startswith(b"%PDF-")
    if ext == "png":
        return raw.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in ("jpg", "jpeg"):
        return raw.startswith(b"\xff\xd8\xff")
    if ext == "docx":
        return raw.startswith((b"PK\x03\x04", b"PK\x05\x06"))
    if ext == "wav":
        return len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WAVE"
    if ext == "mp3":
        return raw.startswith(b"ID3") or (len(raw) >= 2 and raw[0] == 0xFF and (raw[1] & 0xE0) == 0xE0)
    if ext == "ogg":
        return raw.startswith(b"OggS")
    if ext in ("txt", "eml"):
        return b"\x00" not in raw[:8192]
    return False


class Attachment(Model):
    filename: str = Field(min_length=1, max_length=180, pattern=r"^[^/\\\x00-\x1f]+$")
    content: str = Field(min_length=1, max_length=5592408)


def configured():
    return all(os.getenv(k) for k in SETTINGS)


def client():
    if not configured():
        raise HTTPException(503, "File storage unavailable")
    return boto3.client("s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
        region_name="auto", aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        config=Config(signature_version="s3v4", connect_timeout=4, read_timeout=12,
                      retries={"max_attempts": 1}, request_checksum_calculation="when_required"))


def authorize(request, project_id, permission):
    denied = security.check_rbac(request, permission)
    if denied:
        raise HTTPException(denied[0], denied[2])
    uid = request.state.uid
    with storage._connect() as db:
        check_project(db, project_id, uid)
    return uid


def check_project(db, project_id, uid):
    if not db.execute("SELECT 1 FROM projects WHERE id=? AND owner_id=?", (project_id, uid)).fetchone():
        raise HTTPException(404, "Project not found")


@router.get("")
def listing(project_id: str, request: Request):
    uid = authorize(request, project_id, "read")
    with storage._connect() as db:
        rows = db.execute("""SELECT id, filename, size FROM attachments
            WHERE project_id=? AND owner_id=? AND removed=0 ORDER BY filename""", (project_id, uid))
        return {"enabled":configured() and enabled("UPLOADS"), "files":[dict(row) for row in rows]}


def obj(uid, project_id, file_id):
    return dict(Bucket=os.environ["R2_BUCKET"], Key=f"scopewise/{uid}/{project_id}/{file_id}")


@router.post("")
def upload(project_id: str, data: Attachment, request: Request):
    uid = authorize(request, project_id, "write")
    if not enabled("UPLOADS"):
        raise HTTPException(503, "New uploads are disabled")
    try:
        raw = base64.b64decode(data.content, validate=True)
    except binascii.Error:
        raise HTTPException(422, "Invalid encoding") from None
    ext = data.filename.rpartition(".")[2].lower()
    if not raw or len(raw) > 4194304 or ext not in TYPES or not valid_magic_bytes(ext, raw):
        raise HTTPException(422, "Unsupported file or file exceeds 4 MiB")
    file_id = secrets.token_hex(16)
    s3 = client()
    target = obj(uid, project_id, file_id)
    s3.put_object(**target, Body=raw, ContentType="application/octet-stream")
    try:
        with storage._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            check_project(db, project_id, uid)
            db.execute("INSERT INTO attachments(id, owner_id, project_id, filename, size) VALUES (?,?,?,?,?)",
                       (file_id, uid, project_id, data.filename, len(raw)))
    except Exception:
        s3.delete_object(**target)
        raise
    return {"id":file_id, "filename":data.filename, "size":len(raw)}


@router.get("/{file_id}")
def download(project_id: str, file_id: str, request: Request):
    uid = authorize(request, project_id, "read")
    with storage._connect() as db:
        row = db.execute("""SELECT filename FROM attachments
            WHERE id=? AND owner_id=? AND project_id=? AND removed=0""", (file_id, uid, project_id)).fetchone()
    if not row:
        raise HTTPException(404, "File not found")
    body = client().get_object(**obj(uid, project_id, file_id))["Body"]
    try:
        return Response(body.read(4194304), media_type="application/octet-stream",
            headers={"Content-Disposition":"attachment; filename*=UTF-8''"+quote(row["filename"])})
    finally:
        body.close()


def cleanup():
    """Retryable object deletion after a committed database change."""
    with storage._connect() as db:
        deleted = db.execute("SELECT * FROM attachments WHERE removed=1 LIMIT 100").fetchall()
    if not deleted or not configured():
        return
    s3 = client()
    for row in deleted:
        try:
            s3.delete_object(**obj(row["owner_id"], row["project_id"], row["id"]))
        except (BotoCoreError, ClientError):
            continue
        with storage._connect() as db:
            db.execute("DELETE FROM attachments WHERE id=? AND removed=1", (row["id"],))


@router.delete("/{file_id}")
def remove(project_id: str, file_id: str, request: Request):
    uid = authorize(request, project_id, "write")
    with storage._connect() as db:
        if not db.execute("""UPDATE attachments SET removed=1
                WHERE id=? AND owner_id=? AND project_id=? AND removed=0""",
                (file_id, uid, project_id)).rowcount:
            raise HTTPException(404, "File not found")
    cleanup()
    return {"deleted":True}
