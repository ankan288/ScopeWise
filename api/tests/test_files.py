import base64
import json
from io import BytesIO

from fastapi.testclient import TestClient
from botocore.stub import Stubber, ANY

from app import files, main
from app.contracts import ROOT


def test_private_files(monkeypatch, tmp_path):
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path/"private.db"))
    main.rate_buckets.clear()
    owner, other = TestClient(main.app), TestClient(main.app)
    for c,name in ((owner,"Alice"), (other,"Bob")):
        result = c.post("/v1/auth/register", json=dict(full_name=name,email=name+"@example.com",password="TestPass123"))
        assert result.is_success
    snap = json.loads((ROOT/"fixtures/v3-check.json").read_text())
    snap.pop("request_id")
    snap.update(ready=True,blockers=[])
    assert owner.post("/v1/projects",json=dict(id="bakery",title="Test",history=[snap])).is_success
    path="/v1/projects/bakery/files"
    assert owner.get(path).json()["enabled"] is False
    assert other.get(path).status_code == 404
    for key in files.SETTINGS:
        monkeypatch.setenv(key, "testvalue")
    s3=files.client()
    monkeypatch.setattr(files,"client",lambda:s3)
    payload=dict(filename="notes.txt",content=base64.b64encode(b"sample").decode())
    monkeypatch.setenv("FEATURE_UPLOADS", "false")
    assert owner.get(path).json()["enabled"] is False
    assert owner.post(path, json=payload).status_code == 503
    monkeypatch.setenv("FEATURE_UPLOADS", "true")
    # Reject mismatched magic bytes (e.g., executable bytes disguised as .pdf).
    spoofed = dict(filename="fake.pdf", content=base64.b64encode(b"MZ\x90\x00not-a-pdf").decode())
    assert owner.post(path, json=spoofed).status_code == 422
    with Stubber(s3) as stub:
        for delete_project in (False,True):
            stub.add_response("put_object",{},dict(Bucket="testvalue",Key=ANY,Body=b"sample",ContentType="application/octet-stream"))
            assert other.post(path,json=payload).status_code == 404
            result=owner.post(path,json=payload)
            assert result.is_success
            file_id=result.json()["id"]
            url=path+"/"+file_id
            key=files.obj(owner.get("/v1/auth/me").json()["user"]["id"],"bakery",file_id)
            assert owner.get(path).json()["files"] == [result.json()]
            assert other.get(url).status_code == 404
            assert other.delete(url).status_code == 404
            stub.add_response("get_object",dict(Body=BytesIO(b"sample")),key)
            assert owner.get(url).content == b"sample"
            stub.add_response("delete_object",{},key)
            assert owner.delete("/v1/projects/bakery" if delete_project else url).is_success
            assert owner.get(url).status_code == 404
        stub.assert_no_pending_responses()
