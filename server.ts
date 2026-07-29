import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "25mb" }));

  // Helper to initialize GoogleGenAI client
  const getAI = () => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      throw new Error("GEMINI_API_KEY is missing or invalid. Please configure your API Key in Settings > Secrets.");
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  };

  // POST /api/chat - Proxy Gemini AI Chat requests securely
  app.post("/api/chat", async (req, res) => {
    try {
      const { message, notes, summary, chatHistory } = req.body;

      if (!message || typeof message !== "string" || !message.trim()) {
        return res.status(400).json({ error: "User message cannot be empty." });
      }

      const ai = getAI();

      const extractedNotesText = notes && typeof notes === "string" && notes.trim()
        ? notes.trim()
        : "No explicit notes uploaded yet.";

      const summaryContent = summary && typeof summary === "string" && summary.trim()
        ? summary.trim()
        : "No summary generated yet.";

      const systemInstruction = `You are an AI Study Assistant.

Use ONLY the following notes and summary as context.

If the answer is not available in the notes, clearly say:
'I couldn't find that information in the uploaded notes.'

Notes:
${extractedNotesText}

Summary:
${summaryContent}

Answer in a clear, student-friendly format with clean markdown formatting.`;

      // Format conversation history for multi-turn chat
      const formattedContents: any[] = [];

      if (Array.isArray(chatHistory) && chatHistory.length > 0) {
        for (const item of chatHistory) {
          if (item.sender === "user" && item.text) {
            formattedContents.push({
              role: "user",
              parts: [{ text: item.text }]
            });
          } else if ((item.sender === "ai" || item.sender === "assistant" || item.sender === "model") && item.text) {
            formattedContents.push({
              role: "model",
              parts: [{ text: item.text }]
            });
          }
        }
      }

      // Add latest message
      formattedContents.push({
        role: "user",
        parts: [{ text: message.trim() }]
      });

      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: formattedContents,
        config: {
          systemInstruction,
          temperature: 0.3,
        },
      });

      const replyText = response.text || "I couldn't find that information in the uploaded notes.";

      return res.json({ reply: replyText });

    } catch (error: any) {
      console.error("Gemini API server error:", error);
      const errorMessage = error.message || "Failed to process chat with Gemini AI.";
      return res.status(500).json({ error: errorMessage });
    }
  });

  // Vite middleware for dev / static build serving for production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
