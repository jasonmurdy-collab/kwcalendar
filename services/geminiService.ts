
import { GoogleGenAI, Type } from "@google/genai";

// Initialize the Google GenAI client using process.env.API_KEY directly as per guidelines
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const extractEventDetails = async (rawText: string) => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Extract event details from this text and format as JSON: "${rawText}"`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            category: { type: Type.STRING, description: "One of: Lead Gen, Technology, Luxury, Commercial" },
            isVirtual: { type: Type.BOOLEAN },
            location: { type: Type.STRING },
            suggestedTime: { type: Type.STRING }
          }
        }
      }
    });
    // Use the .text property to get the generated output
    const text = response.text || '{}';
    return JSON.parse(text.trim());
  } catch (error) {
    console.error("Gemini Error:", error);
    return null;
  }
};
