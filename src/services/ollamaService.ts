import { TruckInsight } from "../types";

// GLOBAL LOCK: Prevents multiple requests from stacking up and crashing the browser
let isAiThinking = false;

export async function getTruckerInsight(): Promise<TruckInsight> {
  // Local fallbacks to use when offline, busy, or Ollama is missing
  // FIX: Added 'type' to satisfy the strict interface
  const localTips: TruckInsight[] = [
    { title: "Safety Protocol", content: "Always check your blind spots and maintain safe following distance.", type: "security" },
    { title: "Efficiency Tip", content: "Optimizing your route today can save up to 15% in fuel costs.", type: "efficiency" },
    { title: "Maintenance", content: "Pre-trip inspections prevent 80% of preventable roadside breakdowns.", type: "maintenance" }
  ];

  // 1. BUSY CHECK: If AI is already working, don't start a new request.
  if (isAiThinking) {
    return localTips[Math.floor(Math.random() * localTips.length)];
  }

  // Lock the service
  isAiThinking = true;

  try {
    // 2. Setup a timeout so the app doesn't freeze if AI is offline
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000); 

    // 3. Attempt to fetch from local AI
    const response = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal, // Connects the timeout
      body: JSON.stringify({
        model: "llama3", 
        // We prompt the AI to return a specific structure, but we handle the 'type' manually below
        prompt: "Generate a short, professional 'Trucker Safety Tip' for a fleet dashboard. Keep it under 12 words. Respond ONLY with a JSON object: {\"title\": \"Tip Title\", \"content\": \"The message\"}",
        stream: false,
        format: "json"
      }),
    });

    clearTimeout(timeoutId);

    // 4. Handle specific errors
    if (response.status === 404 || !response.ok) {
      console.warn("AI Model not found or Error. Using local safety tips.");
      return localTips[Math.floor(Math.random() * localTips.length)];
    }
    
    // 5. Parse the AI response
    const data = await response.json();
    const result = JSON.parse(data.response);
    
    // FIX: Return object matches TruckInsight interface exactly
    return {
      title: result.title || "Dispatch Alert",
      content: result.content || "Keep your eyes on the road and logs up to date.",
      type: "ai_generated" // Default type for AI content
    };

  } catch (error) {
    // 6. Silently fail to local tips if anything goes wrong (offline, timeout, etc)
    return localTips[Math.floor(Math.random() * localTips.length)];
  } finally {
    // 7. CRITICAL: Release the lock so the next request can run
    isAiThinking = false;
  }
}