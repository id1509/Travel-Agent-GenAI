import os
from dotenv import load_dotenv
import json
import re
import google.generativeai as genai
from typing import Dict, Any, List

# Configure Gemini
load_dotenv()
GEMINI_KEY = os.getenv("GEMINI_API_KEY", None)
if GEMINI_KEY:
    genai.configure(api_key=GEMINI_KEY)


def _gemini_generate(prompt: str, json_output: bool = False) -> str:
    """
    Helper to call Gemini 1.5 Flash with optional JSON structure hints.
    """
    if not GEMINI_KEY:
        return None

    model = genai.GenerativeModel(model_name="models/gemini-1.5-flash")
    resp = model.generate_content(prompt)

    if not resp or not resp.candidates:
        return None

    text = resp.candidates[0].content.parts[0].text.strip()
    if json_output:
        try:
            return json.loads(text)
        except Exception:
            # Try to extract JSON substring if model added extra text
            match = re.search(r"\{.*\}", text, re.S)
            if match:
                try:
                    return json.loads(match.group(0))
                except Exception:
                    return None
    return text


def parse_nl_request(text: str) -> Dict[str, Any]:
    """
    Extract structured preferences from free text using Gemini.
    Fallback: heuristic extraction.
    """
    if GEMINI_KEY:
        prompt = f"""
Extract JSON with fields:
- days (int)
- budget (number, assume local currency)
- tags (list of strings)
- city (string if mentioned)

Input: "{text}"
Return ONLY valid JSON.
"""
        parsed = _gemini_generate(prompt, json_output=True)
        if parsed:
            return parsed

    # Local heuristic fallback
    txt = (text or "").lower()
    days = 3
    m = re.search(r"(\d+)\s*days?", txt)
    if m:
        days = int(m.group(1))
    money = re.search(r"(\d{2,6})", txt)
    budget = int(money.group(1)) if money else 300
    tags = [kw for kw in ["food", "history", "art", "nature", "nightlife", "museum", "shopping", "cozy", "indoor"] if kw in txt]
    city = ""
    m2 = re.search(r"in\s+([A-Za-z\s]+)", text)
    if m2:
        city = m2.group(1).strip()
    return {"days": days, "budget": budget, "tags": tags, "city": city}


def explain_plan(plan: List[Dict[str, Any]]) -> str:
    if GEMINI_KEY:
        prompt = f"Explain briefly why the following itinerary is scheduled this way. Keep under 120 words. Plan (JSON):\n{json.dumps(plan)}"
        resp = _gemini_generate(prompt)
        if resp:
            return resp

    # fallback
    summary = [f"Day {i+1}: {len(day.get('items', []))} stops" for i, day in enumerate(plan)]
    return " ; ".join(summary)


def reflow_plan(event: Dict[str, Any], plan: List[Dict[str, Any]], catalog: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Suggest minimal changes to itinerary after an event (closure, delay, weather).
    """
    if GEMINI_KEY:
        prompt = f"""
Plan JSON: {json.dumps(plan)}
Catalog JSON: {json.dumps(catalog)}
Event: {json.dumps(event)}

Propose minimal changes (swap/replace) to keep schedule consistent.

Return JSON with structure:
{{
  "summary": str,
  "changes": [{{"dayIndex": int, "removeId": str, "addId": str}}]
}}
"""
        parsed = _gemini_generate(prompt, json_output=True)
        if parsed:
            return parsed

    # fallback heuristic
    summary = f"Event: {event.get('reason','unknown')}"
    changes = []
    used = {it.get("id") for d in plan for it in d.get("items", [])}
    replacement = next((p["id"] for p in catalog if p["id"] not in used and p["id"] != event.get("id")), None)

    for di, d in enumerate(plan):
        for it in d.get("items", []):
            if it.get("id") == event.get("id"):
                changes.append({"dayIndex": di, "removeId": event.get("id"), "addId": replacement})
    return {"summary": summary + (f"; suggested replacement {replacement}" if replacement else ""), "changes": changes}


def chat_reply(q: str, plan: List[Dict[str, Any]], catalog: List[Dict[str, Any]]) -> str:
    if GEMINI_KEY:
        prompt = f"You are a travel assistant. Question: {q}\nPlan: {json.dumps(plan)}\nCatalog: {json.dumps(catalog)}\nAnswer succinctly."
        resp = _gemini_generate(prompt)
        if resp:
            return resp

    # fallback
    if "times square" in q.lower():
        return "Short suggestion: visit Times Square at night for the lights; it fits 45m and is open late."
    return "Simulated reply: Chelsea Market is a good quick bite that fits 45–60 minutes."


def rag_enrich(raw: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Convert raw event feed into structured POIs.
    """
    pois = []
    for i, r in enumerate(raw):
        pois.append({
            "id": f"rag-{i}-{abs(hash(r.get('name','')))%10000}",
            "name": r.get("name"),
            "coords": r.get("coords", {"lat": 40.75 + i*0.005, "lng": -73.98 + i*0.005}),
            "duration": r.get("duration", 60),
            "cost": r.get("cost", 0),
            "tags": r.get("tags", ["event"]),
            "hours": {"open": r.get("start", "10:00"), "close": r.get("end", "22:00")}
        })
    return pois