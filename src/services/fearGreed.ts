import { fetchOHLCV } from './yahooFinance';
import type { OHLCV } from '../types/stock';

export interface FGPoint { date: string; score: number }

export interface CNNFearGreed {
  score: number;
  rating: string;
  timestamp: string;
  previousClose: number;
  previous1Week: number;
  previous1Month: number;
  history: FGPoint[];
}

// CNN 歷史資料最早約可回溯到 2021 年中，更早的日期 API 會回 500
const CNN_START = '2021-06-01';

export async function fetchCNNFearGreed(): Promise<CNNFearGreed> {
  const res = await fetch(`/api/cnn/index/fearandgreed/graphdata/${CNN_START}`);
  if (!res.ok) throw new Error(`CNN 恐貪指數取得失敗 (HTTP ${res.status})`);
  const json = await res.json();
  const fg = json.fear_and_greed;
  const raw: { x: number; y: number }[] = json.fear_and_greed_historical?.data ?? [];

  // 同一天可能有多筆（盤中更新），保留當天最後一筆
  const byDate = new Map<string, number>();
  for (const p of raw) byDate.set(new Date(p.x).toISOString().split('T')[0], p.y);
  const history = [...byDate.entries()]
    .map(([date, score]) => ({ date, score }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    score: fg.score,
    rating: fg.rating,
    timestamp: fg.timestamp,
    previousClose: fg.previous_close,
    previous1Week: fg.previous_1_week,
    previous1Month: fg.previous_1_month,
    history,
  };
}

export interface FearGreedBundle {
  cnn: CNNFearGreed;
  nasdaq: OHLCV[];
  vix: OHLCV[];
  vxn: OHLCV[];
  tnx: OHLCV[];
}

export async function fetchFearGreedBundle(): Promise<FearGreedBundle> {
  const [cnn, nasdaq, vix, vxn, tnx] = await Promise.all([
    fetchCNNFearGreed(),
    fetchOHLCV('^IXIC', '1d', '10y'),
    fetchOHLCV('^VIX', '1d', '10y'),
    fetchOHLCV('^VXN', '1d', '10y').catch(() => [] as OHLCV[]),
    fetchOHLCV('^TNX', '1d', '2y').catch(() => [] as OHLCV[]),
  ]);
  return { cnn, nasdaq, vix, vxn, tnx };
}
