"""Transactional email delivered only to account addresses."""
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage


def configured():
    return bool(os.getenv("SMTP_HOST") and os.getenv("SMTP_FROM"))


def deliver(recipient, subject, body):
    if not configured():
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
        logging.error("Transactional mail delivery failed")
        return False
