import type { Route } from "./+types/api.analyze-artwork";

const GEMINI_API_KEY = process.env.VITE_GEMINI_API_KEY;

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  if (!GEMINI_API_KEY) {
    return Response.json({ error: "Gemini API key not configured" }, { status: 500 });
  }

  try {
    const { imageData } = await request.json();

    if (!imageData) {
      return Response.json({ error: "No image provided" }, { status: 400 });
    }

    // Extract base64 data and mime type from data URL
    const matches = imageData.match(/^data:(.+);base64,(.+)$/);
    if (!matches) {
      return Response.json({ error: "Invalid image data format" }, { status: 400 });
    }

    const mimeType = matches[1];
    const base64Data = matches[2];

    // Call Gemini API with vision
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Analyze this artwork image and provide the following information in JSON format:
{
  "title": "The title or name of the artwork if recognizable, otherwise suggest a descriptive title",
  "artistName": "The artist's name if you can identify it, otherwise null",
  "description": "A brief 1-2 sentence description of the artwork, including style, medium, subject matter, and any notable characteristics"
}

If this is a famous or recognizable artwork, provide the actual title and artist. If not, suggest an appropriate title and leave artistName as null. Always provide a description.

Respond ONLY with valid JSON, no other text.`,
                },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 500,
          },
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini API error:", errorText);
      return Response.json({ error: "Failed to analyze image" }, { status: 500 });
    }

    const result = await response.json();
    const text = result.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      return Response.json({ error: "No response from AI" }, { status: 500 });
    }

    // Parse the JSON response
    // Clean up the response - remove markdown code blocks if present
    const cleanedText = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    const analysis = JSON.parse(cleanedText);

    return Response.json({
      title: analysis.title || "",
      artistName: analysis.artistName || "",
      description: analysis.description || "",
    });
  } catch (error) {
    console.error("Error analyzing artwork:", error);
    return Response.json({ error: "Failed to analyze artwork" }, { status: 500 });
  }
}
