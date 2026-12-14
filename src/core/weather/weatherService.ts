import type { AppSettings, Order, WarrantyRecord } from '../../types/domain';
import { buildApiUrl } from '../location/geoContacts';
import { formatVND } from '../money/viMoneyReader';

export interface WeatherForecastSnapshot {
  city: string;
  temperature: number;
  humidity: number;
  windSpeed: number;
  rainProbabilityNextHour: number;
  weatherCode: number;
  conditionLabel: string;
  summaryText: string;
  alerts: string[];
  spokenBriefing: string;
  fetchedAt: string;
}

function describeWmoCode(code: number): string {
  if (code === 0) return 'Trời quang đãng';
  if (code >= 1 && code <= 3) return 'Có mây rải rác';
  if (code === 45 || code === 48) return 'Có sương mù';
  if (code >= 51 && code <= 57) return 'Có mưa phùn nhẹ';
  if (code >= 61 && code <= 67) return 'Có mưa vừa đến mưa to';
  if (code >= 71 && code <= 77) return 'Thời tiết lạnh';
  if (code >= 80 && code <= 82) return 'Có mưa rào bất chợt';
  if (code >= 95) return 'Cảnh báo dông lốc, sấm sét';
  return 'Thời tiết ổn định';
}

export async function fetchRealWeatherSnapshot(
  settings: AppSettings,
  orders: Order[] = [],
  warranties: WarrantyRecord[] = []
): Promise<WeatherForecastSnapshot> {
  const lat = settings.weatherLat || 10.8231;
  const lon = settings.weatherLon || 106.6297;

  interface OpenMeteoResponse {
    current?: {
      temperature_2m?: number;
      relative_humidity_2m?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
    hourly?: {
      precipitation_probability?: number[];
      weather_code?: number[];
    };
  }

  let data: OpenMeteoResponse | null = null;

  // 1. Try app server proxy
  try {
    const res = await fetch(buildApiUrl(`/api/weather?lat=${lat}&lon=${lon}`, settings.serverBaseUrl));
    if (res.ok) {
      data = (await res.json()) as OpenMeteoResponse;
    }
  } catch {
    // fallback below
  }

  // 2. Direct Open-Meteo CORS fallback (for standalone Android APK)
  if (!data?.current) {
    const directUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(
      lon
    )}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,weather_code&forecast_days=1&timezone=Asia%2FHo_Chi_Minh`;
    const directRes = await fetch(directUrl);
    if (!directRes.ok) {
      throw new Error('Không lấy được dữ liệu thời tiết thực tế.');
    }
    data = (await directRes.json()) as OpenMeteoResponse;
  }

  const temperature = Math.round(data?.current?.temperature_2m ?? 0);
  const humidity = Math.round(data?.current?.relative_humidity_2m ?? 0);
  const windSpeed = Math.round(data?.current?.wind_speed_10m ?? 0);
  const weatherCode = data?.current?.weather_code ?? 0;
  const rainProb = Math.round(data?.hourly?.precipitation_probability?.[1] ?? data?.hourly?.precipitation_probability?.[0] ?? 0);
  const conditionLabel = describeWmoCode(weatherCode);

  const alerts: string[] = [];
  if (rainProb >= 50) {
    alerts.push(`Cảnh báo mưa ${rainProb}% trong 1 giờ tới — lưu ý che bạt khi vận chuyển máy móc.`);
  }
  if (weatherCode >= 95 || windSpeed >= 35) {
    alerts.push(`Cảnh báo gió mạnh ${windSpeed} km/h hoặc dông sét tại ${settings.weatherCity}.`);
  }

  const pendingDeliveries = orders.filter((o) => !o.isQuote && o.status === 'pending_delivery');
  if (pendingDeliveries.length > 0) {
    alerts.push(`Có ${pendingDeliveries.length} đơn hàng đang chờ giao máy.`);
  }

  const unpaidOrders = orders.filter((o) => !o.isQuote && o.status !== 'cancelled' && o.debtAmount > 0);
  if (unpaidOrders.length > 0) {
    const totalDebt = unpaidOrders.reduce((s, o) => s + o.debtAmount, 0);
    alerts.push(`Có ${unpaidOrders.length} đơn còn công nợ tổng ${formatVND(totalDebt)}.`);
  }

  const soonWarranties = warranties.filter((w) => {
    const diff = (new Date(w.endDate).getTime() - Date.now()) / 86_400_000;
    return diff >= 0 && diff <= 14;
  });
  if (soonWarranties.length > 0) {
    alerts.push(`Có ${soonWarranties.length} phiếu bảo hành sắp đến hạn trong 14 ngày tới.`);
  }

  const summaryText = `${settings.weatherCity}: ${temperature}°C, ${conditionLabel}, độ ẩm ${humidity}%, gió ${windSpeed} km/h, khả năng mưa 1 giờ tới ${rainProb}%.`;
  const spokenBriefing = [summaryText, ...alerts].join(' ');

  return {
    city: settings.weatherCity,
    temperature,
    humidity,
    windSpeed,
    rainProbabilityNextHour: rainProb,
    weatherCode,
    conditionLabel,
    summaryText,
    alerts,
    spokenBriefing,
    fetchedAt: new Date().toISOString(),
  };
}
