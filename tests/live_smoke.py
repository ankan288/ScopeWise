"""Explicit, opt-in live check. Sends the fictional bakery example to Gemini."""
import asyncio
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "api"))
from app.main import mode
from app.provider import analyze_live
from app.contracts import Analyze, Analysis

async def run():
    if mode() != "live":
        raise SystemExit("Set APP_MODE=live and configure a key in api/.env first.")
    request = Analyze.model_validate_json((root / "fixtures/v1-analyze.json").read_text(encoding="utf8"))
    result = await analyze_live(request)
    if not isinstance(result, Analysis):
        raise SystemExit("Live analysis failed. Check model access, connectivity, quota and key.")
    if not result.changes:
        raise SystemExit("No usable suggestions returned. Inspect the model choice and prompts.")
    print("Live path responded.",len(result.changes),"suggestions,",len(result.warnings),"warnings.")
    print("Review quality and evidence separately in the browser.")

if __name__ == "__main__":
    asyncio.run(run())
