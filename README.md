# Merchant AI | Kirana Ledger

A voice-first credit ledger for kirana shops. The shopkeeper speaks in Hindi or Hinglish, reviews a multi-item Udhaari slip, corrects a line if needed, and approves it once. PostgreSQL saves the entire slip and updates stock together. Payment reminders are simulated; the prototype does not send messages.

**Stack:** React, TypeScript and Vite; Python and FastAPI; Gemini Live through Vertex AI; PostgreSQL. The repository includes Cloud Run deployment configuration. Local voice-bridge tests use a mock; running live voice requires your own configured Google Cloud project.

- [Local setup, test commands and demo script](merchant-ai/README.md)
- [Manual acceptance tests](merchant-ai/TEST-CASES.md)
- [Original Scaler × Wispr Flow project](https://github.com/riteshcoding1/Bharat-AI-CRM), maintained separately
