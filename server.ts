import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-argon',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyHttpError(status: number, message: string): {
  category: '401' | '403' | '404' | '429' | '5xx' | 'timeout' | 'network' | 'unknown';
  label: string;
} {
  const lower = message.toLowerCase();
  if (status === 401 || lower.includes('api_key_invalid') || lower.includes('unauthorized')) {
    return { category: '401', label: '401 — Xác thực thất bại (API key không hợp lệ)' };
  }
  if (status === 403 || lower.includes('permission_denied')) {
    return { category: '403', label: '403 — Không có quyền truy cập tài nguyên hoặc model' };
  }
  if (status === 404 || lower.includes('not_found')) {
    return { category: '404', label: '404 — Sai endpoint, model hoặc tài nguyên không tồn tại' };
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    return { category: '429', label: '429 — Vượt giới hạn tần suất (Rate limit / Quota)' };
  }
  if (status >= 500 && status < 600) {
    return { category: `${'5xx'}` as '5xx', label: `5xx (${status}) — Lỗi máy chủ nhà cung cấp AI` };
  }
  if (lower.includes('timeout') || lower.includes('abort')) {
    return { category: 'timeout', label: 'Timeout — Quá thời gian chờ phản hồi' };
  }
  if (lower.includes('fetch failed') || lower.includes('enotfound') || lower.includes('econnrefused')) {
    return { category: 'network', label: 'Network error — Lỗi kết nối mạng tới máy chủ AI' };
  }
  return { category: 'unknown', label: message || 'Lỗi không xác định' };
}

function isSafeExternalHttpsUrl(rawUrl: string): { ok: boolean; url?: URL; reason?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return { ok: false, reason: 'Chỉ cho phép endpoint HTTPS.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return { ok: false, reason: 'Endpoint nội bộ không được phép.' };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, reason: 'URL endpoint không hợp lệ.' };
  }
}

async function addDirectoryToZip(zip: JSZip, dirPath: string, zipPrefix: string) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const skipNames = new Set([
    'node_modules',
    'dist',
    '.git',
    '.env',
    'build',
    '.gradle',
    '.aistudio',
    '.idx',
    '.playwright-cli',
    'tsconfig.tsbuildinfo',
    'captures',
    'release',
    'exports',
  ]);

  for (const entry of entries) {
    if (skipNames.has(entry.name)) continue;
    if (entry.name.startsWith('.env') && entry.name !== '.env.example') continue;
    if (
      entry.name.endsWith('.keystore') ||
      entry.name.endsWith('.jks') ||
      entry.name.endsWith('.zip') ||
      entry.name.endsWith('.log')
    ) {
      continue;
    }

    const fullPath = path.join(dirPath, entry.name);
    const relZipPath = zipPrefix ? `${zipPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await addDirectoryToZip(zip, fullPath, relZipPath);
    } else if (entry.isFile()) {
      const content = fs.readFileSync(fullPath);
      zip.file(relZipPath, content);
    }
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Allow Capacitor Android APK (https://localhost / capacitor://localhost) and Preview to reach /api/*
  app.use('/api', (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/ai/health', async (req: Request, res: Response) => {
    const client = getGeminiClient();
    if (!client) {
      res.status(200).json({
        ok: false,
        configured: false,
        errorCategory: '401',
        message: 'Chưa cấu hình GEMINI_API_KEY trong Secrets trên máy chủ.',
      });
      return;
    }

    if (req.query.probe === '1') {
      try {
        const result = await client.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: 'Trả lời đúng 2 chữ: Sẵn sàng.',
        });
        res.json({
          ok: true,
          configured: true,
          model: 'gemini-4-hydrogen',
          reply: result.text?.trim() || 'Sẵn sàng',
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        const status = (err as { status?: number })?.status ?? 500;
        const classified = classifyHttpError(status, msg);
        res.status(status >= 400 && status < 600 ? status : 500).json({
          ok: false,
          configured: true,
          errorCategory: classified.category,
          message: classified.label,
        });
      }
      return;
    }

    res.json({ ok: true, configured: true, model: 'gemini-4-hydrogen' });
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const client = getGeminiClient();
    if (!client) {
      res.status(401).json({
        errorCategory: '401',
        message: 'Máy chủ chưa có GEMINI_API_KEY. Vui lòng thiết lập trong Settings > Secrets.',
      });
      return;
    }

    const { prompt, systemInstruction, model, history } = req.body as {
      prompt?: string;
      systemInstruction?: string;
      model?: string;
      history?: Array<{ role: 'user' | 'model'; text: string }>;
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ errorCategory: '400', message: 'Thiếu nội dung câu hỏi.' });
      return;
    }

    const selectedModel = model && ALLOWED_GEMINI_MODELS.has(model) ? model : 'gemini-4-hydrogen';

    try {
      const contents = [
        ...(Array.isArray(history)
          ? history.slice(-8).map((h) => ({
              role: h.role === 'model' ? 'model' : 'user',
              parts: [{ text: String(h.text || '') }],
            }))
          : []),
        { role: 'user', parts: [{ text: prompt }] },
      ];

      const response = await client.models.generateContent({
        model: selectedModel,
        contents,
        config: {
          systemInstruction:
            systemInstruction ||
            'Bạn là Trợ lý AI thông minh của Vĩ Lương Business (chuyên máy móc ngành giày da, ba lô, túi xách). Trả lời tiếng Việt tự nhiên, ngắn gọn, chính xác, không bịa số liệu.',
        },
      });

      res.json({
        text: response.text ?? '',
        model: selectedModel,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = (err as { status?: number })?.status ?? 500;
      const classified = classifyHttpError(status, msg);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        errorCategory: classified.category,
        message: classified.label,
      });
    }
  });

  app.post('/api/ai/parse-order', async (req: Request, res: Response) => {
    const client = getGeminiClient();
    if (!client) {
      res.status(401).json({
        errorCategory: '401',
        message: 'Máy chủ chưa có GEMINI_API_KEY.',
      });
      return;
    }

    const { rawText } = req.body as { rawText?: string };
    if (!rawText || typeof rawText !== 'string') {
      res.status(400).json({ errorCategory: '400', message: 'Thiếu văn bản cần phân tích.' });
      return;
    }

    try {
      const response = await client.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Phân tích văn bản tin nhắn đặt mua máy móc ngành giày da / ba lô / túi xách sau và trích xuất thông tin có thật trong văn bản (không bịa nếu thiếu):\n\n${rawText}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              customerName: { type: Type.STRING },
              customerPhone: { type: Type.STRING },
              customerAddress: { type: Type.STRING },
              depositAmount: { type: Type.NUMBER },
              notes: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                    unitPrice: { type: Type.NUMBER },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      res.json(parsed);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = (err as { status?: number })?.status ?? 500;
      const classified = classifyHttpError(status, msg);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        errorCategory: classified.category,
        message: classified.label,
      });
    }
  });

  app.post('/api/ai/proxy-custom', async (req: Request, res: Response) => {
    const { endpoint, apiKey, model, prompt, systemInstruction } = req.body as {
      endpoint?: string;
      apiKey?: string;
      model?: string;
      prompt?: string;
      systemInstruction?: string;
    };

    if (!endpoint || !apiKey || !model || !prompt) {
      res.status(400).json({ errorCategory: '400', message: 'Thiếu endpoint, model, API key hoặc nội dung.' });
      return;
    }

    const urlCheck = isSafeExternalHttpsUrl(endpoint);
    if (!urlCheck.ok || !urlCheck.url) {
      res.status(400).json({ errorCategory: '403', message: urlCheck.reason || 'Endpoint không hợp lệ.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);

    try {
      const upstream = await fetch(urlCheck.url.toString(), {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            ...(systemInstruction ? [{ role: 'system', content: systemInstruction }] : []),
            { role: 'user', content: prompt },
          ],
        }),
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        const classified = classifyHttpError(upstream.status, errText);
        res.status(upstream.status).json({
          errorCategory: classified.category,
          message: classified.label,
        });
        return;
      }

      const data = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content ?? '';
      res.json({ text, model });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const classified = classifyHttpError(isAbort ? 408 : 0, isAbort ? 'timeout' : msg);
      res.status(isAbort ? 504 : 502).json({
        errorCategory: classified.category,
        message: classified.label,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/weather', async (req: Request, res: Response) => {
    const lat = Number.parseFloat(String(req.query.lat ?? '10.8231'));
    const lon = Number.parseFloat(String(req.query.lon ?? '106.6297'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      res.status(400).json({ message: 'Tọa độ không hợp lệ.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        lat
      )}&longitude=${encodeURIComponent(
        lon
      )}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,weather_code&forecast_days=1&timezone=Asia%2FHo_Chi_Minh`;
      const upstream = await fetch(url, { signal: controller.signal });
      if (!upstream.ok) {
        res.status(upstream.status).json({ message: 'Không lấy được dữ liệu dự báo thời tiết thực tế.' });
        return;
      }
      const data = await upstream.json();
      res.json(data);
    } catch (err: unknown) {
      res.status(502).json({
        message: err instanceof Error ? err.message : 'Lỗi kết nối dịch vụ thời tiết.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/geocode', async (req: Request, res: Response) => {
    const lat = Number.parseFloat(String(req.query.lat ?? ''));
    const lon = Number.parseFloat(String(req.query.lon ?? ''));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      res.status(400).json({ message: 'Tọa độ không hợp lệ.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9_000);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lon)}&accept-language=vi`;
      const upstream = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'ViLuongBusinessApp/1.0',
        },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ message: 'Không thể chuyển tọa độ thành địa chỉ.' });
        return;
      }
      const data = (await upstream.json()) as {
        display_name?: string;
        address?: { city?: string; town?: string; state?: string; province?: string };
      };
      const city =
        data.address?.city || data.address?.town || data.address?.state || data.address?.province;
      res.json({
        address: data.display_name || `${lat.toFixed(6)}, ${lon.toFixed(6)}`,
        city,
      });
    } catch (err: unknown) {
      res.status(502).json({
        message: err instanceof Error ? err.message : 'Lỗi dịch vụ bản đồ định vị.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/places/suggest', async (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) {
      res.json({ items: [] });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=vn&limit=6&accept-language=vi&q=${encodeURIComponent(q)}`;
      const upstream = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'ViLuongBusinessApp/1.0',
        },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ items: [], message: 'Không thể gợi ý địa chỉ lúc này.' });
        return;
      }
      const rows = (await upstream.json()) as Array<{
        place_id?: number;
        display_name?: string;
        lat?: string;
        lon?: string;
        type?: string;
      }>;
      const items = rows
        .filter((r) => r.display_name && r.lat && r.lon)
        .map((r, idx) => ({
          id: String(r.place_id ?? idx),
          displayName: r.display_name as string,
          lat: Number.parseFloat(r.lat as string),
          lng: Number.parseFloat(r.lon as string),
        }));
      res.json({ items });
    } catch (err: unknown) {
      res.status(502).json({
        items: [],
        message: err instanceof Error ? err.message : 'Lỗi gợi ý địa chỉ bản đồ.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/media/search', async (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim();
    if (!q) {
      res.status(400).json({ message: 'Thiếu từ khóa nhạc hoặc video.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
      const upstream = await fetch(ytUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Cookie: 'SOCS=CAI',
          'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
        },
      });
      const html = await upstream.text();
      const collected: Array<{ videoId: string; title: string }> = [];
      const seen = new Set<string>();

      const initialMatch = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
      if (initialMatch?.[1]) {
        try {
          const parsed = JSON.parse(initialMatch[1]);
          const walk = (node: unknown) => {
            if (!node || typeof node !== 'object' || collected.length >= 6) return;
            if (Array.isArray(node)) {
              for (const child of node) walk(child);
              return;
            }
            const obj = node as Record<string, unknown>;
            const vr = obj.videoRenderer as
              | { videoId?: string; title?: { runs?: Array<{ text?: string }>; simpleText?: string } }
              | undefined;
            if (vr?.videoId && !seen.has(vr.videoId)) {
              seen.add(vr.videoId);
              const title =
                vr.title?.runs?.map((r) => r.text ?? '').join('').trim() ||
                vr.title?.simpleText ||
                `${q} #${collected.length + 1}`;
              collected.push({ videoId: vr.videoId, title });
            }
            for (const val of Object.values(obj)) {
              walk(val);
            }
          };
          walk(parsed);
        } catch {
          // fall through to regex fallback below
        }
      }

      if (collected.length === 0) {
        const ids = Array.from(
          new Set(Array.from(html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)).map((m) => m[1]))
        ).slice(0, 6);
        for (let idx = 0; idx < ids.length; idx++) {
          collected.push({ videoId: ids[idx], title: `${q} #${idx + 1}` });
        }
      }

      const items = collected.map((entry) => ({
        videoId: entry.videoId,
        title: entry.title,
        embedUrl: `https://www.youtube.com/embed/${entry.videoId}?autoplay=1&rel=0`,
        watchUrl: `https://www.youtube.com/watch?v=${entry.videoId}`,
        thumbnail: `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`,
      }));

      res.json({ items });
    } catch (err: unknown) {
      res.status(502).json({
        items: [],
        message: err instanceof Error ? err.message : 'Không tìm được danh sách phát.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  let cachedVietQrBanks: { fetchedAt: number; items: Array<Record<string, unknown>> } | null = null;

  app.get('/api/banks', async (_req: Request, res: Response) => {
    const now = Date.now();
    if (cachedVietQrBanks && now - cachedVietQrBanks.fetchedAt < 12 * 60 * 60 * 1000) {
      res.json({ items: cachedVietQrBanks.items, source: 'vietqr-cache' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9_000);
    try {
      const upstream = await fetch('https://api.vietqr.io/v2/banks', {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ViLuongBusinessApp/1.0',
        },
      });
      if (!upstream.ok) {
        if (cachedVietQrBanks) {
          res.json({ items: cachedVietQrBanks.items, source: 'vietqr-stale-cache' });
          return;
        }
        res.status(upstream.status).json({ items: [], message: 'Không tải được danh sách ngân hàng từ VietQR.' });
        return;
      }
      const json = (await upstream.json()) as {
        code?: string;
        data?: Array<{
          id?: number;
          name?: string;
          code?: string;
          bin?: string;
          shortName?: string;
          short_name?: string;
          logo?: string;
          transferSupported?: number;
          lookupSupported?: number;
        }>;
      };
      const items = (Array.isArray(json.data) ? json.data : [])
        .filter((b) => b.code && (b.shortName || b.short_name || b.name))
        .map((b) => ({
          code: String(b.code).toUpperCase(),
          shortName: String(b.shortName || b.short_name || b.code),
          fullName: String(b.name || b.shortName || b.code),
          bin: String(b.bin || ''),
          logo: String(b.logo || ''),
        }));

      if (items.length > 0) {
        cachedVietQrBanks = { fetchedAt: now, items };
      }
      res.json({ items, source: 'vietqr-live' });
    } catch (err: unknown) {
      if (cachedVietQrBanks) {
        res.json({ items: cachedVietQrBanks.items, source: 'vietqr-stale-cache' });
        return;
      }
      res.status(502).json({
        items: [],
        message: err instanceof Error ? err.message : 'Lỗi tải danh sách ngân hàng VietQR.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/tts', async (req: Request, res: Response) => {
    const rawText = String(req.query.q ?? '').trim();
    const tl = String(req.query.tl ?? 'vi').replace(/[^a-zA-Z\-]/g, '').slice(0, 10) || 'vi';
    if (!rawText) {
      res.status(400).json({ message: 'Thiếu văn bản cần đọc.' });
      return;
    }

    const clipped = rawText.slice(0, 220);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
        clipped
      )}&tl=${encodeURIComponent(tl)}&client=tw-ob`;
      const upstream = await fetch(ttsUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({
          message: `Dịch vụ giọng đọc web trả về mã ${upstream.status}.`,
        });
        return;
      }
      const contentType = upstream.headers.get('content-type') || '';
      const arrBuf = await upstream.arrayBuffer();
      if (!contentType.includes('audio') || arrBuf.byteLength === 0) {
        res.status(502).json({
          message: 'Dịch vụ giọng đọc web không trả về dữ liệu âm thanh hợp lệ.',
        });
        return;
      }
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(Buffer.from(arrBuf));
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        message: isAbort
          ? 'Quá thời gian tải giọng đọc web.'
          : err instanceof Error
            ? err.message
            : 'Không kết nối được dịch vụ giọng đọc web.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/project/export-zip', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      await addDirectoryToZip(zip, __dirname, 'vi-luong-business');
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="vi-luong-business-project.zip"');
      res.send(buffer);
    } catch (err: unknown) {
      res.status(500).json({
        message: err instanceof Error ? err.message : 'Không thể đóng gói ZIP dự án.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vi Luong Business server running at http://0.0.0.0:${PORT}`);
  });
}

void startServer();
