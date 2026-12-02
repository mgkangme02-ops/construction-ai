
/* Construction Field AI connection */

window.FieldAI = (() => {
  // Google Cloud Run API endpoint
  const endpoint =
    'https://construction-ai-api-634881594919.us-central1.run.app/api/predict';

  // Allowed construction facility labels
  const labels = new Set([
    'formwork',
    'scaffolding',
    'temporary_safety',
    'temporary_site'
  ]);

  // Browser session storage key
  const ACCESS_KEY = 'field-ai-access-code';

  // Get AI access code
  function getAccessCode() {
    let code = sessionStorage.getItem(ACCESS_KEY);

    if (!code) {
      code = window.prompt('AI 접근 코드를 입력하세요.');

      if (!code || !code.trim()) {
        throw new Error('AI 접근 코드가 입력되지 않았습니다.');
      }

      code = code.trim();
      sessionStorage.setItem(ACCESS_KEY, code);
    }

    return code;
  }

  return {
    // Check whether AI endpoint is configured
    enabled: () => Boolean(endpoint),

    // Send image to Cloud Run and receive Vertex AI predictions
    async predict(file) {
      if (!file) {
        throw new Error('분석할 사진을 선택하세요.');
      }

      const form = new FormData();
      form.append('image', file, file.name || 'image');

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          body: form,
          headers: {
            Authorization: `Bearer ${getAccessCode()}`
          },
          credentials: 'omit',
          signal: ctrl.signal
        });

        const json = await response.json().catch(() => null);

        // Authentication failure
        if (response.status === 401) {
          sessionStorage.removeItem(ACCESS_KEY);
          throw new Error('AI 접근 코드가 올바르지 않습니다. 다시 입력해 주세요.');
        }

        // Server error
        if (!response.ok) {
          throw new Error(
            json?.detail || `AI 서버 오류: ${response.status}`
          );
        }

        // Validate response format
        if (!Array.isArray(json?.predictions)) {
          throw new Error('AI 응답 형식이 올바르지 않습니다.');
        }

        // Filter and deduplicate predictions
        const unique = new Map();

        for (const p of json.predictions) {
          if (
            p &&
            labels.has(p.label) &&
            typeof p.confidence === 'number' &&
            Number.isFinite(p.confidence) &&
            p.confidence >= 0 &&
            p.confidence <= 1
          ) {
            unique.set(
              p.label,
              Math.max(
                p.confidence,
                unique.get(p.label) ?? 0
              )
            );
          }
        }

        if (!unique.size) {
          throw new Error('유효한 AI 결과가 없습니다.');
        }

        // Sort by confidence and return top 3
        return [...unique]
          .map(([label, confidence]) => ({
            label,
            confidence
          }))
          .sort((a, b) => b.confidence - a.confidence)
          .slice(0, 3);

      } catch (error) {
        if (error.name === 'AbortError') {
          throw new Error('AI 분석 시간이 초과되었습니다. 다시 시도해 주세요.');
        }

        throw error;

      } finally {
        clearTimeout(timer);
      }
    }
  };
})();
