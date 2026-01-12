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
                  text: `Analyze this painting/artwork image. You must respond with JSON only.

STEP 1 - CONTENT CHECK:
If the image contains pornographic, sexually explicit, or inappropriate content, respond ONLY with:
{"error": "inappropriate_content", "message": "This image contains inappropriate content and cannot be uploaded."}

STEP 2 - ARTWORK IDENTIFICATION:
You must ONLY identify artworks that are FAMOUS and that you are 100% CERTAIN about. This means:
- The artwork must be a well-known, widely published piece (e.g., Mona Lisa, Starry Night, The Scream)
- You must be absolutely certain of both the title AND the artist
- If you have ANY doubt, leave title and artistName as null

STEP 3 - METADATA EXTRACTION (ALWAYS DO THIS):
Regardless of whether you can identify the artwork, you MUST analyze the visual properties of the image.

Respond with this JSON structure:
{
  "identified": true/false,
  "title": "The exact title" or null if unknown,
  "artistName": "Artist's full name" or null if unknown,
  "description": "1-2 sentence description" or null if unknown,
  "yearCreated": year as number or null if unknown,

  "metadata": {
    "artMovement": ["array of applicable styles/movements"],
    "timePeriod": "one of: Ancient, Medieval, Renaissance, Baroque, 18th Century, 19th Century, Early 20th Century, Late 20th Century, Contemporary",
    "genre": "one of: History Painting, Portrait, Genre Scene, Landscape, Seascape, Cityscape, Still Life, Animal, Abstract, Religious, Mythological",
    "subjectTags": ["specific subject elements like: flowers, woman, child, horse, ocean, forest, fruit, etc."],
    "colorPalette": {
      "temperature": "one of: warm, cool, neutral, mixed",
      "saturation": "one of: vibrant, muted, monochromatic",
      "brightness": "one of: light, dark, high-contrast",
      "dominantColors": ["list 2-4 main colors like: blue, gold, crimson, earth tones, pastels, etc."]
    },
    "complexity": "one of: simple, moderate, complex",
    "representationalLevel": "one of: photorealistic, realistic, stylized, semi-abstract, abstract",
    "mood": ["1-3 moods from: joyful, serene, melancholic, dramatic, mysterious, playful, somber, romantic, tense, peaceful, energetic, contemplative"],
    "medium": "best guess of medium like: Oil on canvas, Watercolor, Acrylic, Fresco, Tempera, Pastel, Mixed media, or Unknown",
    "brushwork": "one of: smooth, visible, impasto, flat, gestural, mixed"
  }
}

Art Movement options include (pick all that apply): Renaissance, Mannerism, Baroque, Rococo, Neoclassicism, Romanticism, Realism, Impressionism, Post-Impressionism, Expressionism, Fauvism, Cubism, Futurism, Dadaism, Surrealism, Abstract Expressionism, Pop Art, Minimalism, Contemporary, Folk Art, Academic Art, Pre-Raphaelite, Art Nouveau, Art Deco, or other specific movements.

CRITICAL:
- For title/artistName: When in doubt, use null. Do NOT guess or make up names.
- For metadata: ALWAYS provide your best visual analysis. This should be based on what you SEE in the image.
- The metadata analysis is separate from identification - you can analyze visual properties of any painting.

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
            temperature: 0.3,
            maxOutputTokens: 1500,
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

    // Handle error responses from the AI
    if (analysis.error === "inappropriate_content") {
      return Response.json({
        error: analysis.message || "This image contains inappropriate content and cannot be uploaded."
      }, { status: 400 });
    }

    // Build response with identification info and metadata
    const responseData: Record<string, unknown> = {
      identified: analysis.identified || false,
      title: analysis.title || null,
      artistName: analysis.artistName || null,
      description: analysis.description || null,
      yearCreated: analysis.yearCreated || null,
    };

    // Include metadata if present
    if (analysis.metadata) {
      responseData.metadata = {
        artMovement: analysis.metadata.artMovement || [],
        timePeriod: analysis.metadata.timePeriod || null,
        genre: analysis.metadata.genre || null,
        subjectTags: analysis.metadata.subjectTags || [],
        colorPalette: analysis.metadata.colorPalette || null,
        complexity: analysis.metadata.complexity || null,
        representationalLevel: analysis.metadata.representationalLevel || null,
        mood: analysis.metadata.mood || [],
        medium: analysis.metadata.medium || null,
        brushwork: analysis.metadata.brushwork || null,
      };
    }

    return Response.json(responseData);
  } catch (error) {
    console.error("Error analyzing artwork:", error);
    return Response.json({ error: "Failed to analyze artwork" }, { status: 500 });
  }
}
