import type { AIProviderConfig } from '../../types/domain';
import { buildApiUrl } from '../location/geoContacts';
import { extractMonetaryAmounts } from '../money/viMoneyReader';

export interface AIErrorResult {
  category: '401' | '403' | '404' | '429' | '5xx' | 'timeout' | 'network' | 'unknown';
  message: string;
}

export interface AIAskResult {
  ok: boolean;
  text?: string;
  providerId: string;
  model: string;
  error?: AIErrorResult;
}

// Runtime memory-only storage for optional custom backup/APK provider keys (never hardcoded in source)
const runtimeBackupKeys = new Map<string, string>();

export function setRuntimeBackupProviderKey(providerId: string, apiKey: string): void {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    runtimeBackupKeys.delete(providerId);
  } else {
    runtimeBackupKeys.set(providerId, trimmed);
  }
}

export function hasRuntimeBackupProviderKey(providerId: string): boolean {
  return runtimeBackupKeys.has(providerId);
}

async function callDirectGeminiWithRuntimeKey(params: {
  apiKey: string;
  model: string;
  prompt: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  jsonMime?: boolean;
}): Promise<{ ok: boolean; text?: string; errorCategory?: AIErrorResult['category']; message?: string }> {
  const modelId = params.model || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelId
  )}:generateContent?key=${encodeURIComponent(params.apiKey.trim())}`;

  const contents = [
    ...(params.history || []).slice(-8).map((h) => ({
      role: h.role === 'model' ? 'model' : 'user',
      parts: [{ text: h.text }],
    })),
    { role: 'user', parts: [{ text: params.prompt }] },
  ];

  const body: Record<string, unknown> = { contents };
  if (params.systemInstruction) {
    body.systemInstruction = { parts: [{ text: params.systemInstruction }] };
  }
  if (params.jsonMime) {
    body.generationConfig = { responseMimeType: 'application/json' };
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        ok: false,
        errorCategory: res.status === 401 || res.status === 403 ? (String(res.status) as '401' | '403') : res.status === 429 ? '429' : 'unknown',
        message: json.error?.message || `Lỗi Gemini (${res.status})`,
      };
    }
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return { ok: true, text };
  } catch {
    return { ok: false, errorCategory: 'network', message: 'Không kết nối được API Gemini trực tiếp.' };
  }
}

export async function testGeminiServerHealth(
  probe = true,
  serverBaseUrl?: string
): Promise<{
  ok: boolean;
  category?: string;
  message: string;
}> {
  const directKey = runtimeBackupKeys.get('gemini-server');
  try {
    const res = await fetch(buildApiUrl(`/api/ai/health${probe ? '?probe=1' : ''}`, serverBaseUrl));
    const data = (await res.json()) as {
      ok?: boolean;
      errorCategory?: string;
      message?: string;
      reply?: string;
    };
    if (res.ok && data.ok) {
      return {
        ok: true,
        message: data.reply ? `Kết nối Gemini thành công (${data.reply})` : 'Máy chủ Gemini đã sẵn sàng.',
      };
    }
    if (!directKey) {
      return {
        ok: false,
        category: data.errorCategory || String(res.status),
        message: data.message || 'Kiểm tra kết nối thất bại.',
      };
    }
  } catch {
    if (!directKey) {
      return {
        ok: false,
        category: 'network',
        message: 'Network error — Chưa kết nối được máy chủ AI. Có thể dán Gemini Key trực tiếp trong Cài đặt nếu dùng APK độc lập.',
      };
    }
  }

  if (directKey) {
    const direct = await callDirectGeminiWithRuntimeKey({
      apiKey: directKey,
      model: 'gemini-2.5-flash',
      prompt: 'Trả lời 2 chữ: Sẵn sàng.',
    });
    return direct.ok
      ? { ok: true, message: `Kết nối Gemini trực tiếp thành công (${direct.text?.trim() || 'Sẵn sàng'})` }
      : { ok: false, category: direct.errorCategory, message: direct.message || 'Lỗi key Gemini trực tiếp.' };
  }

  return { ok: false, category: 'network', message: 'Không thể kết nối AI.' };
}

export async function callAIWithFallback(params: {
  prompt: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  providers: AIProviderConfig[];
  serverBaseUrl?: string;
}): Promise<AIAskResult> {
  const activeProviders = [...params.providers]
    .filter((p) => p.enabled)
    .sort((a, b) => a.priority - b.priority);

  if (activeProviders.length === 0) {
    return {
      ok: false,
      providerId: 'none',
      model: '',
      error: {
        category: '401',
        message: 'Chưa bật nhà cung cấp AI nào trong Cài đặt.',
      },
    };
  }

  let lastError: AIErrorResult = { category: 'unknown', message: 'Không thể kết nối AI.' };

  for (const provider of activeProviders) {
    if (provider.type === 'gemini_server') {
      try {
        const res = await fetch(buildApiUrl('/api/ai/chat', params.serverBaseUrl), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: params.prompt,
            systemInstruction: params.systemInstruction,
            model: provider.model,
            history: params.history,
          }),
        });
        const data = (await res.json()) as { text?: string; model?: string; errorCategory?: string; message?: string };
        if (res.ok && data.text !== undefined) {
          return {
            ok: true,
            text: data.text,
            providerId: provider.id,
            model: data.model || provider.model,
          };
        }
        lastError = {
          category: (data.errorCategory as AIErrorResult['category']) || 'unknown',
          message: data.message || `Lỗi ${res.status}`,
        };
      } catch {
        lastError = {
          category: 'network',
          message: 'Network error — Chưa kết nối được máy chủ Gemini.',
        };
      }

      // Direct APK/browser Gemini fallback if user pasted a Gemini key in Settings
      const directKey = runtimeBackupKeys.get(provider.id);
      if (directKey) {
        const directRes = await callDirectGeminiWithRuntimeKey({
          apiKey: directKey,
          model: 'gemini-2.5-flash',
          prompt: params.prompt,
          systemInstruction: params.systemInstruction,
          history: params.history,
        });
        if (directRes.ok && directRes.text !== undefined) {
          return {
            ok: true,
            text: directRes.text,
            providerId: provider.id,
            model: 'gemini-2.5-flash',
          };
        }
        lastError = {
          category: directRes.errorCategory || 'unknown',
          message: directRes.message || lastError.message,
        };
      }
    } else {
      const key = runtimeBackupKeys.get(provider.id);
      if (!key) {
        lastError = {
          category: '401',
          message: `${provider.name}: Chưa dán API Key dự phòng trong phiên làm việc.`,
        };
        continue;
      }

      try {
        // Direct CORS-friendly fetch first on standalone APK, or via /api/ai/proxy-custom when server is reachable
        const targetUrl = params.serverBaseUrl || (typeof window !== 'undefined' && window.location.protocol.startsWith('http') && !window.Capacitor?.isNativePlatform?.() ? buildApiUrl('/api/ai/proxy-custom', params.serverBaseUrl) : '');
        const res = targetUrl
          ? await fetch(targetUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                endpoint: provider.endpoint,
                apiKey: key,
                model: provider.model,
                prompt: params.prompt,
                systemInstruction: params.systemInstruction,
              }),
            })
          : await fetch(provider.endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${key}`,
              },
              body: JSON.stringify({
                model: provider.model,
                messages: [
                  ...(params.systemInstruction ? [{ role: 'system', content: params.systemInstruction }] : []),
                  { role: 'user', content: params.prompt },
                ],
              }),
            });

        const data = (await res.json()) as {
          text?: string;
          choices?: Array<{ message?: { content?: string } }>;
          errorCategory?: string;
          message?: string;
        };
        const extractedText = data.text ?? data.choices?.[0]?.message?.content;
        if (res.ok && extractedText !== undefined) {
          return {
            ok: true,
            text: extractedText,
            providerId: provider.id,
            model: provider.model,
          };
        }
        lastError = {
          category: (data.errorCategory as AIErrorResult['category']) || 'unknown',
          message: data.message || `Lỗi ${res.status}`,
        };
      } catch {
        lastError = {
          category: 'network',
          message: 'Network error — Không thể kết nối tới nhà cung cấp dự phòng.',
        };
      }
    }
  }

  return {
    ok: false,
    providerId: activeProviders[0].id,
    model: activeProviders[0].model,
    error: lastError,
  };
}

export async function parseOrderTextWithAI(
  rawText: string,
  serverBaseUrl?: string,
  _providers?: AIProviderConfig[]
): Promise<{
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  depositAmount?: number;
  notes?: string;
  items?: Array<{ name: string; quantity: number; unitPrice: number }>;
}> {
  // 1. Try server Gemini parser
  try {
    const res = await fetch(buildApiUrl('/api/ai/parse-order', serverBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText }),
    });
    if (res.ok) {
      return res.json();
    }
  } catch {
    // fallback below
  }

  // 2. Try direct runtime Gemini key on standalone APK
  const directKey = runtimeBackupKeys.get('gemini-server');
  if (directKey) {
    const direct = await callDirectGeminiWithRuntimeKey({
      apiKey: directKey,
      model: 'gemini-2.5-flash',
      jsonMime: true,
      prompt: `Trích xuất JSON đơn hàng từ câu tiếng Việt sau với các khóa { customerName, customerPhone, customerAddress, depositAmount, notes, items: [{ name, quantity, unitPrice }] }:\n\n${rawText}`,
    });
    if (direct.ok && direct.text) {
      try {
        return JSON.parse(direct.text);
      } catch {
        // continue to deterministic parser
      }
    }
  }

  // 3. Deterministic Vietnamese NLP fallback (works 100% offline in APK too)
  const phoneMatch = rawText.match(/(?:\+?84|0)(?:3|5|7|8|9)\d[\d.\-\s]{7,10}/);
  const nameMatch = rawText.match(/(?:anh|chị|chi|chú|chu|cô|co|bác|bac|ông|ong|bà|ba|khách|khach)\s+([A-ZÀ-Ỹa-zà-ỹ\s]{1,28}?)(?=\s+(?:0\d|\+?84|ở|o\b|địa chỉ|dia chi|đặt|dat|mua|lấy|lay|,|$))/i);
  const addrMatch = rawText.match(/(?:ở|địa chỉ|giao về|giao tới|tại)\s+([^,\n]+(?:,\s*[^,\n]+)*?)(?=\s+(?:đặt|mua|lấy|giá|cọc|$))/i);
  const machineMatch = rawText.match(/(?:đặt|mua|lấy)\s+(\d+\s*)?(máy[^,\n]*?)(?=\s+(?:giá|cọc|,|$))/i);
  const amounts = extractMonetaryAmounts(rawText);

  let depositAmount = 0;
  let unitPrice = 0;
  for (const amt of amounts) {
    const idx = amt.startIndex;
    const before = rawText.slice(Math.max(0, idx - 18), idx).toLowerCase();
    if (/cọc|coc|ứng|ung|trước|truoc/.test(before)) {
      depositAmount = amt.numericValue;
    } else if (unitPrice === 0) {
      unitPrice = amt.numericValue;
    }
  }

  return {
    customerName: nameMatch ? nameMatch[0].trim() : undefined,
    customerPhone: phoneMatch ? phoneMatch[0].replace(/[.\-\s]/g, '') : undefined,
    customerAddress: addrMatch ? addrMatch[1].trim() : undefined,
    depositAmount: depositAmount > 0 ? depositAmount : undefined,
    notes: rawText,
    items: [
      {
        name: machineMatch ? machineMatch[2].trim() : rawText.slice(0, 60),
        quantity: machineMatch && machineMatch[1] ? Math.max(1, Number.parseInt(machineMatch[1], 10)) : 1,
        unitPrice,
      },
    ],
  };
}
