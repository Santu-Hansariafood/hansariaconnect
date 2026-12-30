"""
Python example - copy the useful parts into your app.
Install once:  pip install requests
Run:           python -m dotenv run -- python examples/python-example.py
               (or export the HANSARIA_* variables another way)
"""
import os
import requests

BASE_URL = os.environ.get("HANSARIA_BASE_URL", "http://localhost:4000").rstrip("/")
API_KEY = os.environ["HANSARIA_API_KEY"]  # raises if not set - fail fast
SENDER_USER_ID = os.environ.get("HANSARIA_SENDER_USER_ID", "")

HEADERS = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}


def check_connection(**params):
    """Verify the API key (and optional sender/template) before sending."""
    response = requests.get(
        f"{BASE_URL}/api/v1/connection/test", headers=HEADERS, params=params, timeout=30
    )
    payload = response.json()
    if not response.ok:
        raise RuntimeError(payload.get("error") or f"HTTP {response.status_code}")
    return payload


def send_message(to, text, **extra):
    """Send one in-app message to a registered user (mobile or chat account id)."""
    body = {"toUserId": str(to), "text": text, **extra}
    if SENDER_USER_ID and "fromUserId" not in body:
        body["fromUserId"] = SENDER_USER_ID
    response = requests.post(
        f"{BASE_URL}/api/v1/messages/send", headers=HEADERS, json=body, timeout=30
    )
    payload = response.json()
    if not response.ok:
        raise RuntimeError(payload.get("error") or f"HTTP {response.status_code}")
    return payload


def send_to_many(recipients, **defaults):
    """Send to many recipients; each message is stored directly in the database."""
    sent, failed = [], []
    for recipient in recipients:
        target = recipient.get("to")
        try:
            result = send_message(**{**defaults, **recipient})
            sent.append({"to": target, "id": result["message"]["id"]})
        except Exception as error:  # noqa: BLE001 - report per recipient
            failed.append({"to": target, "error": str(error)})
    return {"total": len(recipients), "sent": sent, "failed": failed}


if __name__ == "__main__":
    print("Connection:", check_connection()["message"])

    single = send_message("9876543210", "Your order #1234 has been shipped.")
    print("Sent id:", single["message"]["id"])

    many = send_to_many(
        [
            {"to": "9876543210", "text": "Hi Asha, your order is on the way."},
            {"to": "9876500000", "text": "Hi Ravi, your order is on the way."},
        ]
    )
    print("Sent:", len(many["sent"]), "Failed:", len(many["failed"]))
