import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.VITE_GEMINI_API_KEY!);

interface SurveyDataForSummary {
  surveyTitle: string;
  questions: {
    questionText: string;
    questionType: "open_answer" | "boolean" | "scale_1_10";
    aggregatedResponses: string;
  }[];
  artworkCount: number;
  responseCount: number;
}

export async function generateSurveySummary(
  data: SurveyDataForSummary
): Promise<string> {
  const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

  const questionsText = data.questions
    .map(
      (q, i) =>
        `Question ${i + 1}: "${q.questionText}" (${q.questionType})\nResponses: ${q.aggregatedResponses}`
    )
    .join("\n\n");

  const prompt = `You are a sophisticated museum curator writing about the results of an art survey.
Your tone should be eloquent, insightful, and refined - like something you'd read on a museum placard or in an exhibition catalog.

Survey Title: "${data.surveyTitle}"
Number of Artworks Evaluated: ${data.artworkCount}
Number of Survey Responses: ${data.responseCount}

Questions and Aggregated Responses:
${questionsText}

Write a 2-3 paragraph summary that:
1. Captures the essence of what the survey revealed about the collection
2. Draws insightful observations about the artistic principles evaluated
3. Uses sophisticated, curatorial language befitting a fine art institution
4. Avoids being overly technical or statistical - instead, weave the data into narrative insights

Begin your summary:`;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text();
  } catch (error) {
    console.error("Gemini API error:", error);
    throw new Error("Failed to generate AI summary");
  }
}
