import axios from "axios";

const client = axios.create({
  baseURL: "http://127.0.0.1:5000/api",
  timeout: 15000,
});

export const genaiParse = (text) => client.post("/genai/parse", { text }).then(r => r.data);
export const genaiExplain = (plan) => client.post("/genai/explain", { plan }).then(r => r.data);
export const genaiReflow = (event, plan, catalog) => client.post("/genai/reflow", { event, plan, catalog }).then(r => r.data);
export const genaiChat = (q, plan, catalog) => client.post("/genai/chat", { q, plan, catalog }).then(r => r.data);
export const genaiRag = (raw) => client.post("/genai/rag", { raw }).then(r => r.data);