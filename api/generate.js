export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const { gradeSchool, subject, questionType, difficulty, scopeText } = req.body || {};
  const apiKey = process.env.GEMINI_API_KEY;
  const sheetWebhookUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL;

  if (!apiKey) {
    return res.status(500).json({ error: "서버에 GEMINI_API_KEY가 설정되지 않았습니다." });
  }

  const prompt = `
당신은 대한민국 중·고등학교 내신 기출 변형문제를 전문적으로 출제하는 강사입니다.
학생 요청 조건에 맞춰 실제 학교 중간·기말고사 수준의 내신 변형문제와 정답 및 상세 해설을 작성하세요.

- 학년/학교: ${gradeSchool || ""}
- 과목: ${subject || ""}
- 출제 유형: ${questionType || ""}
- 난이도: ${difficulty || ""}
- 시험 범위 및 지문/내용:
${scopeText || ""}
`.trim();

  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastErrorMessage = "AI 응답을 생성하지 못했습니다.";

  try {
    for (const model of models) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 4096 }
          })
        }
      );

      const data = await response.json();

      if (!response.ok || data.error) {
        lastErrorMessage = data?.error?.message || `Gemini API 요청 실패 (${response.status})`;
        continue;
      }

      const outputText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!outputText) {
        lastErrorMessage = "모델에서 빈 응답을 반환했습니다.";
        continue;
      }

      if (sheetWebhookUrl) {
        await fetch(sheetWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gradeSchool, subject, questionType, difficulty, scopeText })
        }).catch((logErr) => console.error("Sheet logging failed:", logErr));
      }

      return res.status(200).json({ result: outputText });
    }

    throw new Error(lastErrorMessage);
  } catch (error) {
    return res.status(500).json({ error: error.message || "AI 응답을 생성하지 못했습니다." });
  }
}
