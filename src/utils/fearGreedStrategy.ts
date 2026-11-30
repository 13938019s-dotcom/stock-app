import type { OHLCV } from '../types/stock';
import type { FGPoint } from '../services/fearGreed';

export interface StrategyParams {
  cnnThreshold: number;   // 極度恐懼門檻（≤）
  cnnWindow: number;      // 近 N 個交易日內曾跌入極度恐懼即算成立
  vixDropPct: number;     // VIX 自階段高點回落 %
  vixPeakWindow: number;  // 階段高點回看天數
  noNewLowDays: number;   // 近 N 日不再創新低
  useVXN: boolean;        // 改用納指波動率 VXN
}

export const DEFAULT_PARAMS: StrategyParams = {
  cnnThreshold: 24,
  cnnWindow: 1,
  vixDropPct: 5,
  vixPeakWindow: 20,
  noNewLowDays: 3,
  useVXN: false,
};

export interface DayRow {
  date: string;
  close: number;
  low: number;
  ema20: number | null;
  ma200: number | null;
  cnn: number | null;
  vol: number | null;        // VIX 或 VXN 收盤
  volPeak: number | null;
  volDropPct: number | null;
  tnx: number | null;
  c1: boolean;               // 情緒：CNN 極度恐懼
  c2: boolean;               // 動能：VIX 高位回落
  c3: boolean;               // 價格：不創新低＋站回 EMA20
  downtrend: boolean;        // 主跌浪：跌破 MA200 且 MA200 下彎
  yieldRising: boolean;      // 10 年期美債息持續上行
  signal: boolean;           // 三條件共振
}

function ema(values: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  const out: (number | null)[] = [];
  let prev: number | null = null;
  values.forEach((v, i) => {
    if (i < period - 1) { out.push(null); return; }
    if (prev === null) prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
    else prev = v * k + prev * (1 - k);
    out.push(prev);
  });
  return out;
}

function sma(values: number[], period: number): (number | null)[] {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    if (i >= period) sum -= values[i - period];
    return i >= period - 1 ? sum / period : null;
  });
}

/** 依日期對齊，缺值沿用前一筆（CNN 與 Yahoo 的交易日不完全一致） */
function alignByDate(dates: string[], series: { date: string; value: number }[]): (number | null)[] {
  const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
  let j = 0;
  let last: number | null = null;
  return dates.map(d => {
    while (j < sorted.length && sorted[j].date <= d) { last = sorted[j].value; j++; }
    return last;
  });
}

export function buildRows(
  nasdaq: OHLCV[], cnn: FGPoint[], vix: OHLCV[], vxn: OHLCV[], tnx: OHLCV[], p: StrategyParams,
): DayRow[] {
  const dates = nasdaq.map(d => d.date);
  const closes = nasdaq.map(d => d.close);
  const ema20 = ema(closes, 20);
  const ma200 = sma(closes, 200);
  const cnnA = alignByDate(dates, cnn.map(x => ({ date: x.date, value: x.score })));
  // 只用 CNN 實際有資料之後的日期，避免沿用值污染更早的區段
  const cnnStart = cnn[0]?.date ?? '9999';
  const volSrc = p.useVXN && vxn.length > 0 ? vxn : vix;
  const volA = alignByDate(dates, volSrc.map(x => ({ date: x.date, value: x.close })));
  const tnxA = alignByDate(dates, tnx.map(x => ({ date: x.date, value: x.close })));

  return nasdaq.map((d, i) => {
    const cnnVal = d.date >= cnnStart ? cnnA[i] : null;

    let c1 = false;
    for (let k = Math.max(0, i - p.cnnWindow + 1); k <= i; k++) {
      const v = dates[k] >= cnnStart ? cnnA[k] : null;
      if (v !== null && v <= p.cnnThreshold) { c1 = true; break; }
    }

    let volPeak: number | null = null;
    let peakIdx = -1;
    for (let k = Math.max(0, i - p.vixPeakWindow + 1); k <= i; k++) {
      const v = volA[k];
      if (v !== null && (volPeak === null || v > volPeak)) { volPeak = v; peakIdx = k; }
    }
    const vol = volA[i];
    const volDropPct = volPeak && vol !== null ? ((volPeak - vol) / volPeak) * 100 : null;
    const c2 = volDropPct !== null && peakIdx < i && volDropPct >= p.vixDropPct;

    let c3 = false;
    const e = ema20[i];
    if (e !== null && i >= 20) {
      const recentLow = Math.min(...nasdaq.slice(i - p.noNewLowDays + 1, i + 1).map(x => x.low));
      const priorLow = Math.min(...nasdaq.slice(i - 19, i - p.noNewLowDays + 1).map(x => x.low));
      c3 = d.close > e && recentLow > priorLow;
    }

    const m = ma200[i];
    const mPrev = i >= 20 ? ma200[i - 20] : null;
    const downtrend = m !== null && mPrev !== null && d.close < m && m < mPrev;

    const t = tnxA[i];
    const tPrev = i >= 20 ? tnxA[i - 20] : null;
    const yieldRising = t !== null && tPrev !== null && t - tPrev > 0.25;

    return {
      date: d.date, close: d.close, low: d.low, ema20: e, ma200: m,
      cnn: cnnVal, vol, volPeak, volDropPct, tnx: t,
      c1, c2, c3, downtrend, yieldRising,
      signal: c1 && c2 && c3,
    };
  });
}

export interface BacktestTrade {
  date: string;
  entry: number;
  cnn: number | null;
  downtrend: boolean;
  ret1m: number | null;
  ret3m: number | null;
  ret6m: number | null;
}

export interface BacktestStat {
  label: string;
  n: number;
  winRate: number | null;
  avg: number | null;
}

const HORIZONS = { ret1m: 21, ret3m: 63, ret6m: 126 } as const;

/** 取「首次觸發」的日子，觸發後冷卻 cooldown 個交易日避免同一波重複計算 */
export function runBacktest(rows: DayRow[], pick: (r: DayRow) => boolean, cooldown = 20): BacktestTrade[] {
  const trades: BacktestTrade[] = [];
  let lastIdx = -Infinity;
  rows.forEach((r, i) => {
    if (r.cnn === null || !pick(r) || i - lastIdx < cooldown) return;
    lastIdx = i;
    const fwd = (n: number) => (rows[i + n] ? ((rows[i + n].close - r.close) / r.close) * 100 : null);
    trades.push({
      date: r.date, entry: r.close, cnn: r.cnn, downtrend: r.downtrend,
      ret1m: fwd(HORIZONS.ret1m), ret3m: fwd(HORIZONS.ret3m), ret6m: fwd(HORIZONS.ret6m),
    });
  });
  return trades;
}

export function summarize(trades: BacktestTrade[]): BacktestStat[] {
  const labels: Record<keyof typeof HORIZONS, string> = { ret1m: '1 個月', ret3m: '3 個月', ret6m: '6 個月' };
  return (Object.keys(HORIZONS) as (keyof typeof HORIZONS)[]).map(k => {
    const vals = trades.map(t => t[k]).filter((v): v is number => v !== null);
    return {
      label: labels[k],
      n: vals.length,
      winRate: vals.length ? (vals.filter(v => v > 0).length / vals.length) * 100 : null,
      avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
    };
  });
}

export function cnnZone(score: number): { label: string; color: string; bg: string } {
  if (score <= 24) return { label: '極度恐懼', color: 'text-red-400', bg: 'bg-red-500' };
  if (score <= 44) return { label: '恐懼', color: 'text-orange-400', bg: 'bg-orange-500' };
  if (score <= 55) return { label: '中性', color: 'text-slate-300', bg: 'bg-slate-400' };
  if (score <= 74) return { label: '貪婪', color: 'text-lime-400', bg: 'bg-lime-500' };
  return { label: '極度貪婪', color: 'text-emerald-400', bg: 'bg-emerald-500' };
}
