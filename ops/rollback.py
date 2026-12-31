"""Automatically roll back a newly live Render release after repeatable app failures."""
import os
import re
import time
from urllib.parse import urlsplit

import requests


class Render:
    def __init__(self, service, token):
        if not re.fullmatch(r"srv-[a-z0-9]+", service) or not token:
            raise ValueError("Missing or invalid Render configuration")
        self.base = "https://api.render.com/v1/services/" + service
        self.headers = {"Authorization": "Bearer " + token}

    def verify_origin(self, origin):
        r = requests.get(self.base, headers=self.headers, timeout=12)
        r.raise_for_status()
        if r.json()["serviceDetails"]["url"].rstrip("/") != origin:
            raise ValueError("Probe URL does not match Render service")

    def deployments(self):
        r = requests.get(self.base + "/deploys?limit=10", headers=self.headers, timeout=12)
        r.raise_for_status()
        return [item["deploy"] for item in r.json()]

    def rollback(self, target):
        r = requests.post(self.base + "/rollback", headers=self.headers,
                          json={"deployId": target}, timeout=15)
        r.raise_for_status()


def probe(origin):
    # An unavailable database or network is inconclusive, not evidence of a bad build.
    try:
        def get(path):
            return requests.get(origin + path, timeout=8, allow_redirects=False,
                                headers={"Cache-Control": "no-cache"})
        health = get("/health")
        if get("/ready").status_code != 200:
            return None
        if health.status_code >= 500:
            return False
        if health.status_code != 200:
            return None
        if health.json().get("status") != "ok":
            return False
        guest = get("/v1/projects")
        shell = get("/")
        if {guest.status_code, shell.status_code} & {408, 429, 502, 503, 504}:
            return None
        return guest.status_code == 401 and shell.status_code == 200 and 'id="root"' in shell.text
    except (requests.RequestException, ValueError):
        return None


def watch(api, sha, origin, sleep=time.sleep):
    url = urlsplit(origin)
    if url.scheme != "https" or not url.hostname or url.netloc != url.hostname or url.path or url.query or url.fragment:
        raise ValueError("Use the direct HTTPS Render origin")
    api.verify_origin(origin)
    for _ in range(60):
        deploys = api.deployments()
        top = deploys[0]
        if top.get("commit", {}).get("id") == sha:
            if top["status"] == "live":
                break
            if top["status"] in {"build_failed", "update_failed", "canceled", "deactivated"}:
                raise RuntimeError("Release did not become live. No rollback attempted.")
        sleep(10)
    else:
        raise RuntimeError("Matching deploy not found. No rollback attempted.")
    previous = next((d for d in deploys[1:] if d["status"] == "deactivated"), None)
    for _ in range(3):
        sleep(15)
        ok = probe(origin)
        if ok:
            return
        if ok is None:
            raise RuntimeError("Inconclusive health check. Investigate manually.")
    if not previous or previous["commit"]["id"] == sha:
        raise RuntimeError("No distinct previous release. Investigate manually.")
    latest = api.deployments()[0]
    if latest["id"] != top["id"] or latest["status"] != "live":
        raise RuntimeError("Deploy changed during checks. Aborting rollback.")
    api.rollback(previous["id"])
    for _ in range(36):
        sleep(10)
        restored = api.deployments()[0]
        if restored["status"] == "live" and restored["commit"]["id"] == previous["commit"]["id"]:
            if probe(origin):
                raise RuntimeError("Unhealthy release rolled back. Previous version verified.")
            break
    raise RuntimeError("Rollback requested but recovery unverified. Investigate now.")


if __name__ == "__main__":
    env = os.environ
    client = Render(env["RENDER_SERVICE_ID"], env["RENDER_API_KEY"])
    watch(client, env["GITHUB_SHA"], env["RENDER_ORIGIN"])
