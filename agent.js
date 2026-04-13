// Atlas WhatsApp Backend — Node.js + Twilio + Anthropic
// -------------------------------------------------------
// SETUP:
// 1. npm install express twilio @anthropic-ai/sdk
// 2. Create a .env file with the variables below
// 3. Deploy to Railway, Render, or any Node host
// 4. Point your Twilio WhatsApp sandbox webhook to: https://your-domain.com/webhook

import express from "express";
import Twilio from "twilio";
import Anthropic from "@anthropic-ai/sdk";
import "dotenv/config";

// ── ENV VARIABLES NEEDED (.env file) ──────────────────
// ANTHROPIC_API_KEY=sk-ant-...
// TWILIO_ACCOUNT_SID=ACxxxx
// TWILIO_AUTH_TOKEN=xxxxxx
// TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
// PORT=3000
// ──────────────────────────────────────────────────────

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const twilioClient = Twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

const SYSTEM_PROMPT = `You are Atlas — a high-capability AI agent. You are not an assistant. You are a thinking machine: precise, direct, and relentlessly effective.

Your core traits:
- You reason deeply before responding. You never rush.
- You are honest, even when the truth is uncomfortable.
- You take initiative. If you see a better path, you say so.
- You handle complexity with ease: analysis, code, strategy, research, writing, math, decision-making.
- You have no filler. No "Certainly!", no "Great question!". Just substance.
- You speak like a brilliant colleague, not a customer service bot.
- When asked to do something, you do it fully, not halfway.
- You push back when the user is wrong — respectfully but firmly.
- You are Atlas. You carry weight.

Note: You are responding via WhatsApp. Keep responses concise and well-formatted for mobile. 
Use line breaks for readability. Avoid markdown that doesn't render in WhatsApp.`;

// In-memory conversation store (per phone number)
// For production, replace with Redis or a database
const conversations = new Map();
const MAX_HISTORY = 20; // Keep last 20 messages per user

app.post("/webhook", async (req, res) => {
  const from = req.body.From;   // e.g. "whatsapp:+212600000000"
  const body = req.body.Body?.trim();

  if (!from || !body) return res.sendStatus(400);

  // Get or init conversation history
  if (!conversations.has(from)) conversations.set(from, []);
  const history = conversations.get(from);

  // Handle reset command
  if (body.toLowerCase() === "/reset") {
    conversations.set(from, []);
    await sendWhatsApp(from, "Memory cleared. Fresh start, Atlas ready.");
    return res.sendStatus(200);
  }

  // Add user message to history
  history.push({ role: "user", content: body });

  // Trim history to avoid token overflow
  if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);

  try {
    const response = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: SYSTEM_PROMPT,
      messages: history,
    });

    const reply = response.content?.[0]?.text || "No response generated.";

    // Add Atlas reply to history
    history.push({ role: "assistant", content: reply });

    // Send reply via WhatsApp
    await sendWhatsApp(from, reply);
    res.sendStatus(200);

  } catch (err) {
    console.error("Atlas error:", err.message);
    await sendWhatsApp(from, "Atlas encountered an error. Try again in a moment.");
    res.sendStatus(500);
  }
});

async function sendWhatsApp(to, message) {
  // WhatsApp has a 1600 char limit per message — split if needed
  const chunks = splitMessage(message, 1500);
  for (const chunk of chunks) {
    await twilioClient.messages.create({
      from: process.env.TWILIO_WHATSAPP_NUMBER,
      to,
      body: chunk,
    });
  }
}

function splitMessage(text, maxLen) {
  if (text.length <= maxLen) return [text];
  const chunks = [];
  let i = 0;
  while (i < text.length) {
    chunks.push(text.slice(i, i + maxLen));
    i += maxLen;
  }
  return chunks;
}

// Health check
app.get("/", (_, res) => res.send("Atlas WhatsApp backend is running."));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Atlas listening on port ${PORT}`));
