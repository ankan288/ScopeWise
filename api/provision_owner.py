"""Operator-only promotion of an existing verified workspace account."""
import argparse
from app.main import storage

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("email", help="Verified email of the registered operator")
    args = parser.parse_args()
    if not storage.update_user_role(args.email, "owner"):
        raise SystemExit("No matching account. Verify the email and database.")
    print("Workspace role administration enabled.")
