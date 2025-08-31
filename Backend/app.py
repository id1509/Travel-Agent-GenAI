from flask import Flask, request, jsonify
from flask_cors import CORS
from service import parse_nl_request, explain_plan, reflow_plan, chat_reply, rag_enrich
import os

app = Flask(__name__, static_folder=None)
CORS(app)

@app.route("/api/genai/parse", methods=["POST"])
def parse_route():
    body = request.json or {}
    text = body.get("text", "")
    parsed = parse_nl_request(text)
    return jsonify(parsed)

@app.route("/api/genai/explain", methods=["POST"])
def explain_route():
    body = request.json or {}
    plan = body.get("plan", [])
    explanation = explain_plan(plan)
    return jsonify({"explanation": explanation})

@app.route("/api/genai/reflow", methods=["POST"])
def reflow_route():
    body = request.json or {}
    event = body.get("event", {})
    plan = body.get("plan", [])
    catalog = body.get("catalog", [])
    result = reflow_plan(event, plan, catalog)
    return jsonify(result)

@app.route("/api/genai/chat", methods=["POST"])
def chat_route():
    body = request.json or {}
    q = body.get("q", "")
    plan = body.get("plan", [])
    catalog = body.get("catalog", [])
    reply = chat_reply(q, plan, catalog)
    return jsonify({"reply": reply})

@app.route("/api/genai/rag", methods=["POST"])
def rag_route():
    body = request.json or {}
    raw = body.get("raw", [])
    pois = rag_enrich(raw)
    return jsonify({"pois": pois})

if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)