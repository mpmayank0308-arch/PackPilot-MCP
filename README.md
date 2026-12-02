 PackPilot MCP is a full-stack AI-powered travel planning, disruption monitoring, and trip-readiness web application built with Next.js
  (React + TypeScript) on the frontend and FastAPI (Python) with SQLite session/auth persistence on the backend.

  Core Capabilities

  • Gmail Booking Sync (Read-Only): Scans Gmail for flight itineraries, hotel bookings, and airline refund/cancellation updates.
  • Google Calendar & Collision Audits: Pulls upcoming events (90-day lookahead), detects schedule collisions between flight arrivals +
  transit buffers and calendar meetings, and gates calendar writes behind user approval.
  • Weather-Adaptive Packing & Readiness: Uses Open-Meteo forecasts (up to 16 days) alongside trip duration and purpose to generate packing
  checklists and compute a trip readiness score.
  • Flight Disruption & Refund Assistant: Evaluates delay/cancellation eligibility under frameworks like India DGCA CAR, EU261 / UK261, and
  US DOT, checks live flight status (via Aviationstack when configured), provides airline-specific refund links and step-by-step guides,
  generates a pre-filled claim kit with applicable rights/clauses, and tracks refund claims.
  • Voice Briefings (ElevenLabs + Browser Fallback): Summarizes travel overviews and refund claim reports into spoken audio using ElevenLabs
  TTS (with Web Speech API fallback when no API key is configured).
