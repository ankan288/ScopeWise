"""Transactional email delivered only to account addresses."""
from .reliability import enabled, event
import os
import smtplib
import ssl
import httpx
import re
from urllib.parse import urlsplit
from email.message import EmailMessage


def configured():
    if os.getenv("RESEND_API_KEY"):
        return bool(os.getenv("RESEND_FROM"))
    return bool(os.getenv("SMTP_HOST") and os.getenv("SMTP_FROM"))


def invitation_origin():
    if not enabled("INVITATIONS"):
        return None
    origin = os.getenv("PUBLIC_APP_URL", "").rstrip("/")
    url = urlsplit(origin)
    if (configured() and url.scheme == "https" and url.hostname and not url.username
            and not url.path and not url.query and not url.fragment):
        return origin
    return None


def deliver(recipient, subject, body, *, key=None):
    if not configured():
        return False
    if not re.fullmatch(r"[^@,;<>\s]+@[^@,;<>\s]+\.[^@,;<>\s]+", recipient):
        return False
    if os.getenv("RESEND_API_KEY"):
        headers = {"Authorization": "Bearer " + os.environ["RESEND_API_KEY"]}
        if key:
            headers["Idempotency-Key"] = key
        try:
            response = httpx.post("https://api.resend.com/emails", headers=headers,
                json={"from": os.environ["RESEND_FROM"], "to": [recipient],
                      "subject": subject, "text": body}, timeout=12)
            if response.is_success and response.json().get("id"):
                return True
        except (ValueError, httpx.HTTPError, AttributeError):
            pass
        event("email_failure", reason="resend_unacknowledged")
        return False
    message = EmailMessage()
    message['From'] = os.environ['SMTP_FROM']
    message['To'] = recipient
    message['Subject'] = subject
    message.set_content(body)
    try:
        with smtplib.SMTP_SSL(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT","465")),
                              context=ssl.create_default_context(), timeout=12) as server:
            if os.getenv("SMTP_USER"):
                server.login(os.environ["SMTP_USER"],os.environ.get("SMTP_PASSWORD",""))
            server.send_message(message)
        return True
    except (OSError, ValueError, smtplib.SMTPException):
        event("email_failure", reason="delivery_failed")
        return False
