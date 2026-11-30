import { useEffect, useMemo, useState } from 'react';
import { ComposedChart, Line, Scatter, XAxis, YAxis, ResponsiveContainer, ReferenceLine, ReferenceArea, Tooltip } from 'recharts';
import { fetchFearGreedBundle } from '../services/fearGreed';
import type { FearGreedBundle } from '../services/fearGreed';
import { buildRows, runBacktest, summarize, cnnZone, DEFAULT_PARAMS } from '../utils/fearGreedStrategy';
import type { StrategyParams, BacktestTrade, BacktestStat } from '../utils/fearGreedStrategy';
import { CollapsibleCard } from './CollapsibleCard';

const CARD = 'bg-[#0c1628] rounded-xl border border-slate-700/40 p-5 shadow-[0_4px_24px_rgba(0,0,0,0.4)]';

const tooltipStyle = {
  contentStyle: {
    fontSize: 11, borderRadius: 8,
    border: '1px solid rgba(59,130,246,0.2)',
    backgroundColor: '#0c1628',
    color: '#cbd5e1',
  },
};
const tickStyle = { fontSize: 9, fill: '#475569' };

const fmtPct = (v: number | null, digits = 1) =>
  v === null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`;
const pctColor = (v: number | null) =>
  v === null ? 'text-slate-600' : v > 0 ? 'text-red-400' : v < 0 ? 'text-green-400' : 'text-slate-400';

function ConditionCard({ ok, title, sub, detail }: { ok: boolean; title: string; sub: string; detail: React.ReactNode }) {
  return (
    <div className={`rounded-lg border p-3 ${ok ? 'bg-emerald-950/40 border-emerald-700/50' : 'bg-slate-900/50 border-slate-700/40'}`}>
      <div className="flex items-center gap-2">
        <span className="text-lg">{ok ? '✅' : '⬜'}</span>
        <div>
          <div className={`text-sm font-semibold ${ok ? 'text-emerald-300' : 'text-slate-300'}`}>{title}</div>
          <div className="text-[11px] text-slate-500">{sub}</div>
        </div>
      </div>
      <div className="mt-2 text-xs text-slate-400 leading-relaxed">{detail}</div>
    </div>
  );
}

function CNNGauge({ score }: { score: number }) {
  const zones = [
    { to: 24, cls: 'bg-red-600/70', label: '極度恐懼' },
    { to: 44, cls: 'bg-orange-500/60', label: '恐懼' },
    { to: 55, cls: 'bg-slate-500/60', label: '中性' },
    { to: 74, cls: 'bg-lime-500/60', label: '貪婪' },
    { to: 100, cls: 'bg-emerald-500/70', label: '極度貪婪' },
  ];
  let from = 0;
  return (
    <div className="relative pt-5">
      <div className="flex h-3 rounded-full overflow-hidden">
        {zones.map(z => {
          const w = z.to - from;
          from = z.to;
          return <div key={z.label} className={z.cls} style={{ width: `${w}%` }} title={z.label} />;
        })}
      </div>
      <div className="absolute top-0 -translate-x-1/2 text-xs text-white font-bold" style={{ left: `${score}%` }}>
        ▼
      </div>
      <div className="flex justify-between text-[10px] text-slate-500 mt-1">
        <span>0 極度恐懼</span><span>25</span><span>45</span><span>56</span><span>75</span><span>極度貪婪 100</span>
      </div>
    </div>
  );
}

function StatTable({ title, stats }: { title: string; stats: BacktestStat[] }) {
  return (
    <div className="bg-slate-900/50 rounded-lg border border-slate-700/40 p-3">
      <div className="text-sm font-semibold text-slate-200 mb-2">{title}</div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-slate-500">
            <th className="text-left font-normal py-1">持有期間</th>
            <th className="text-right font-normal">樣本數</th>
            <th className="text-right font-normal">上漲勝率</th>
            <th className="text-right font-normal">平均報酬</th>
          </tr>
        </thead>
        <tbody>
          {stats.map(s => (
            <tr key={s.label} className="border-t border-slate-800">
              <td className="py-1 text-slate-300">{s.label}</td>
              <td className="text-right text-slate-400">{s.n}</td>
              <td className="text-right text-slate-200 font-medium">{s.winRate === null ? '—' : `${s.winRate.toFixed(0)}%`}</td>
              <td className={`text-right ${pctColor(s.avg)}`}>{fmtPct(s.avg)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NumInput({ label, value, onChange, step = 1, min, max }: {
  label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-400">
      {label}
      <input
        type="number" value={value} step={step} min={min} max={max}
        onChange={e => { const v = Number(e.target.value); if (!Number.isNaN(v)) onChange(v); }}
        className="w-14 bg-slate-800/80 border border-slate-700/50 rounded px-1.5 py-0.5 text-slate-200 text-xs"
      />
    </label>
  );
}

export function FearGreedPanel() {
  const [data, setData] = useState<FearGreedBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useState<StrategyParams>(DEFAULT_PARAMS);
  const [chartRange, setChartRange] = useState<126 | 252 | 756>(252);

  const [reloadKey, setReloadKey] = useState(0);

  const load = () => {
    setLoading(true);
    setError(null);
    setReloadKey(k => k + 1);
  };
  useEffect(() => {
    let cancelled = false;
    fetchFearGreedBundle()
      .then(d => { if (!cancelled) setData(d); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const rows = useMemo(
    () => (data ? buildRows(data.nasdaq, data.cnn.history, data.vix, data.vxn, data.tnx, params) : []),
    [data, params],
  );
  const signalTrades = useMemo(() => runBacktest(rows, r => r.signal), [rows]);
  const cnnOnlyTrades = useMemo(() => runBacktest(rows, r => r.c1 && r.cnn !== null && r.cnn <= params.cnnThreshold), [rows, params.cnnThreshold]);
  const signalStats = useMemo(() => summarize(signalTrades), [signalTrades]);
  const filteredStats = useMemo(() => summarize(signalTrades.filter(t => !t.downtrend)), [signalTrades]);
  const cnnOnlyStats = useMemo(() => summarize(cnnOnlyTrades), [cnnOnlyTrades]);

  if (loading) {
    return <div className="flex items-center justify-center h-40 text-slate-500 text-sm">載入 CNN 恐貪指數、VIX、納指資料中…</div>;
  }
  if (error || !data || rows.length === 0) {
    return (
      <div className={CARD}>
        <div className="text-red-300 text-sm">⚠️ {error ?? '無資料'}</div>
        <button onClick={load} className="mt-3 text-xs px-3 py-1 rounded bg-blue-700 hover:bg-blue-600 text-white">重新載入</button>
      </div>
    );
  }

  const last = rows[rows.length - 1];
  const cnnScore = data.cnn.score;
  const zone = cnnZone(cnnScore);
  const volName = params.useVXN && data.vxn.length > 0 ? 'VXN' : 'VIX';
  const metCount = [last.c1, last.c2, last.c3].filter(Boolean).length;
  const lowSinceDays = (() => {
    let minIdx = rows.length - 1;
    for (let k = rows.length - 20; k < rows.length; k++) if (rows[k].low < rows[minIdx].low) minIdx = k;
    return rows.length - 1 - minIdx;
  })();

  let verdict: { icon: string; text: string; desc: string; cls: string };
  if (last.downtrend && metCount >= 2) {
    verdict = { icon: '⛔', text: '主跌浪中：只觀望、不抄底', desc: '納指跌破 MA200 且 MA200 下彎，趨勢破位時情緒超跌無效，可能迎來更深殺跌。', cls: 'from-red-950/80 border-red-700/50 text-red-300' };
  } else if (metCount === 3) {
    verdict = { icon: '🟢', text: '三指標共振：高勝率撈底點', desc: '情緒到位、恐慌退潮、價格止跌。仍須設好停損停利，此策略只抓階段性修復行情。', cls: 'from-emerald-950/80 border-emerald-600/50 text-emerald-300' };
  } else if (metCount === 2) {
    verdict = { icon: '🟡', text: '接近撈底條件，等待最後確認', desc: '已有兩項條件成立，單一指標不出手；等第三項確認再進場，避免抄在半山腰。', cls: 'from-amber-950/80 border-amber-600/50 text-amber-300' };
  } else if (cnnScore >= 75) {
    verdict = { icon: '🔥', text: '極度貪婪：別人貪婪時要恐懼', desc: '市場狂熱，見頂風險升高，不宜追高，可考慮分批獲利了結。', cls: 'from-orange-950/80 border-orange-600/50 text-orange-300' };
  } else {
    verdict = { icon: '⚪', text: '未達撈底條件：耐心等待', desc: '「恐懼時貪婪」不是逢跌就買，而是等恐慌充分釋放、風險收益比轉正的時機。', cls: 'from-slate-900/80 border-slate-600/50 text-slate-300' };
  }

  const chartRows = rows.slice(-chartRange).map(r => ({
    ...r,
    sig: r.signal ? r.close : null,
    dateShort: r.date.slice(2),
  }));
  const set = <K extends keyof StrategyParams>(k: K, v: StrategyParams[K]) => setParams(p => ({ ...p, [k]: v }));

  return (
    <div className="space-y-4">
      {/* 結論 */}
      <div className={`rounded-xl border bg-gradient-to-br to-[#0c1628] p-5 ${verdict.cls}`}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="text-xs text-slate-500 mb-1">恐慌撈底策略 · 資料日期 {last.date}</div>
            <div className="text-xl font-bold flex items-center gap-2">{verdict.icon} {verdict.text}</div>
            <div className="text-sm text-slate-400 mt-1.5 max-w-2xl">{verdict.desc}</div>
          </div>
          <div className="text-right">
            <div className="text-3xl font-bold text-slate-100">{metCount}<span className="text-base text-slate-500">/3</span></div>
            <div className="text-[11px] text-slate-500">條件成立</div>
            <button onClick={load} className="mt-2 text-[11px] px-2 py-0.5 rounded border border-slate-600/50 text-slate-400 hover:text-slate-200">↻ 更新</button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
          <ConditionCard
            ok={last.c1}
            title="① 情緒溫度"
            sub={`CNN 恐貪指數 ≤ ${params.cnnThreshold}`}
            detail={<>目前 <b className={zone.color}>{cnnScore.toFixed(0)}（{zone.label}）</b>，{params.cnnWindow === 1 ? '今日' : `近 ${params.cnnWindow} 個交易日內`}{last.c1 ? '處於' : '未在'}極度恐懼區。</>}
          />
          <ConditionCard
            ok={last.c2}
            title="② 恐慌力度"
            sub={`${volName} 自高點回落 ≥ ${params.vixDropPct}%`}
            detail={<>{volName} {last.vol?.toFixed(2)}，近 {params.vixPeakWindow} 日高點 {last.volPeak?.toFixed(2)}，回落 <b className="text-slate-200">{last.volDropPct?.toFixed(1)}%</b>
              {last.volPeak !== null && last.volPeak >= 40 ? '（高點曾破 40 極度恐慌）' : last.volPeak !== null && last.volPeak >= 30 ? '（高點曾破 30 恐慌區）' : ''}
              {last.volDropPct !== null && last.volDropPct < 1 ? '。仍在飆升，絕對禁止撈底！' : ''}</>}
          />
          <ConditionCard
            ok={last.c3}
            title="③ 價格確認"
            sub={`納指近 ${params.noNewLowDays} 日不創新低＋站回 EMA20`}
            detail={<>納指 {last.close.toFixed(0)}，EMA20 {last.ema20?.toFixed(0)}（{last.ema20 && last.close > last.ema20 ? '已站上' : '在下方'}）；20 日最低點出現在 {lowSinceDays === 0 ? '今天' : `${lowSinceDays} 日前`}。</>}
          />
        </div>

        {(last.downtrend || last.yieldRising) && (
          <div className="mt-3 space-y-1.5">
            {last.downtrend && (
              <div className="text-xs text-red-300 bg-red-950/50 border border-red-800/40 rounded px-3 py-1.5">
                ⛔ 避險鐵律一：納指 {last.close.toFixed(0)} 低於 MA200 {last.ma200?.toFixed(0)} 且 MA200 下彎，屬主跌浪，只可觀望。
              </div>
            )}
            {last.yieldRising && (
              <div className="text-xs text-amber-300 bg-amber-950/50 border border-amber-800/40 rounded px-3 py-1.5">
                ⚠️ 避險鐵律四：10 年期美債息率 {last.tnx?.toFixed(2)}%，近 20 日上升超過 0.25 個百分點；AI 股對息率極敏感，情緒再恐慌也可能續跌。
              </div>
            )}
          </div>
        )}
      </div>

      {/* CNN 恐貪指數 */}
      <div className={CARD}>
        <h3 className="font-semibold text-slate-200 flex items-center gap-2">
          😱 CNN 貪婪恐懼指數
          <a href="https://edition.cnn.com/markets/fear-and-greed" target="_blank" rel="noopener noreferrer"
             className="text-xs font-normal text-blue-400 hover:text-blue-300 underline underline-offset-2">CNN 官網 ↗</a>
        </h3>
        <div className="flex items-end gap-6 flex-wrap mt-3">
          <div>
            <div className={`text-4xl font-bold ${zone.color}`}>{cnnScore.toFixed(0)}</div>
            <div className={`text-sm ${zone.color}`}>{zone.label}</div>
          </div>
          {[
            ['前一收盤', data.cnn.previousClose],
            ['一週前', data.cnn.previous1Week],
            ['一個月前', data.cnn.previous1Month],
          ].map(([l, v]) => (
            <div key={l as string} className="text-center">
              <div className={`text-lg font-semibold ${cnnZone(v as number).color}`}>{(v as number).toFixed(0)}</div>
              <div className="text-[11px] text-slate-500">{l}</div>
            </div>
          ))}
        </div>
        <CNNGauge score={cnnScore} />
      </div>

      {/* 走勢圖 */}
      <div className={CARD}>
        <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
          <h3 className="font-semibold text-slate-200">📈 三指標走勢</h3>
          <div className="flex gap-1">
            {([[126, '半年'], [252, '1 年'], [756, '3 年']] as const).map(([n, l]) => (
              <button key={n} onClick={() => setChartRange(n)}
                className={`text-xs px-2 py-0.5 rounded ${chartRange === n ? 'bg-blue-700 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}>{l}</button>
            ))}
          </div>
        </div>

        <div className="text-xs text-slate-500 mb-1">納斯達克指數 · <span className="text-amber-400">EMA20</span> · <span className="text-emerald-400">● 共振訊號</span></div>
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={chartRows} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
            <XAxis dataKey="dateShort" tick={tickStyle} minTickGap={40} />
            <YAxis tick={tickStyle} domain={['auto', 'auto']} width={48} />
            <Tooltip {...tooltipStyle} formatter={(v) => (typeof v === 'number' ? v.toFixed(0) : String(v))} />
            <Line dataKey="close" name="納指" stroke="#60a5fa" dot={false} strokeWidth={1.5} isAnimationActive={false} />
            <Line dataKey="ema20" name="EMA20" stroke="#fbbf24" dot={false} strokeWidth={1} isAnimationActive={false} />
            <Line dataKey="ma200" name="MA200" stroke="#a78bfa" dot={false} strokeWidth={1} strokeDasharray="4 3" isAnimationActive={false} />
            <Scatter dataKey="sig" name="訊號" fill="#34d399" isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>

        <div className="text-xs text-slate-500 mt-3 mb-1">CNN 恐貪指數（紅區 ≤ {params.cnnThreshold} 極度恐懼）</div>
        <ResponsiveContainer width="100%" height={120}>
          <ComposedChart data={chartRows} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
            <XAxis dataKey="dateShort" tick={tickStyle} minTickGap={40} />
            <YAxis tick={tickStyle} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} width={48} />
            <Tooltip {...tooltipStyle} formatter={(v) => (typeof v === 'number' ? v.toFixed(1) : String(v))} />
            <ReferenceArea y1={0} y2={params.cnnThreshold} fill="#ef4444" fillOpacity={0.12} />
            <ReferenceArea y1={75} y2={100} fill="#10b981" fillOpacity={0.1} />
            <Line dataKey="cnn" name="CNN" stroke="#f97316" dot={false} strokeWidth={1.5} isAnimationActive={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>

        <div className="text-xs text-slate-500 mt-3 mb-1">{volName} 恐慌指數（30 恐慌 / 40 極度恐慌）</div>
        <ResponsiveContainer width="100%" height={120}>
          <ComposedChart data={chartRows} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
            <XAxis dataKey="dateShort" tick={tickStyle} minTickGap={40} />
            <YAxis tick={tickStyle} domain={['auto', 'auto']} width={48} />
            <Tooltip {...tooltipStyle} formatter={(v) => (typeof v === 'number' ? v.toFixed(2) : String(v))} />
            <ReferenceLine y={30} stroke="#f97316" strokeDasharray="3 3" />
            <ReferenceLine y={40} stroke="#ef4444" strokeDasharray="3 3" />
            <Line dataKey="vol" name={volName} stroke="#e879f9" dot={false} strokeWidth={1.5} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* 參數 */}
      <CollapsibleCard title={<h3 className="font-semibold text-slate-200">⚙️ 策略參數</h3>} defaultOpen={false}>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <NumInput label="CNN 門檻 ≤" value={params.cnnThreshold} onChange={v => set('cnnThreshold', v)} min={5} max={50} />
          <NumInput label="CNN 回看日數" value={params.cnnWindow} onChange={v => set('cnnWindow', Math.max(1, v))} min={1} max={10} />
          <NumInput label="VIX 回落 % ≥" value={params.vixDropPct} onChange={v => set('vixDropPct', v)} step={0.5} min={1} max={30} />
          <NumInput label="VIX 高點回看日數" value={params.vixPeakWindow} onChange={v => set('vixPeakWindow', Math.max(5, v))} min={5} max={60} />
          <NumInput label="不創新低日數" value={params.noNewLowDays} onChange={v => set('noNewLowDays', Math.min(15, Math.max(1, v)))} min={1} max={15} />
          <label className="flex items-center gap-1.5 text-xs text-slate-400">
            <input type="checkbox" checked={params.useVXN} onChange={e => set('useVXN', e.target.checked)} disabled={data.vxn.length === 0} />
            改用 VXN（納指專屬波動率）
          </label>
          <button onClick={() => setParams(DEFAULT_PARAMS)} className="text-xs text-blue-400 hover:text-blue-300">還原預設</button>
        </div>
        <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
          CNN 回看日數：預設 1 = 依原文嚴格要求「當天」三條件同時成立。調大（如 3）會放寬成「近 N 日內曾 ≤ 24」，訊號變多，但實測會把 2021–2022 熊市中的假反彈一併放進來。
        </p>
      </CollapsibleCard>

      {/* 回測 */}
      <CollapsibleCard title={<h3 className="font-semibold text-slate-200">🧪 歷史回測（{rows.find(r => r.cnn !== null)?.date.slice(0, 7)} 起，納指）</h3>}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <StatTable title="三指標共振（全部）" stats={signalStats} />
          <StatTable title="三指標共振（排除主跌浪）" stats={filteredStats} />
          <StatTable title={`只看 CNN ≤ ${params.cnnThreshold}（對照組）`} stats={cnnOnlyStats} />
        </div>
        <p className="text-[11px] text-slate-500 mt-2">
          以首次觸發日收盤進場、20 個交易日內不重複計算；1/3/6 個月 = 21/63/126 個交易日。CNN 歷史資料只能取得約 2021 年中以後，樣本數有限，僅供參考。
        </p>
        <TradeList trades={signalTrades} />
      </CollapsibleCard>

      {/* 策略說明 */}
      <CollapsibleCard title={<h3 className="font-semibold text-slate-200">📖 策略說明：別人恐懼時貪婪</h3>} defaultOpen={false}>
        <div className="text-sm text-slate-400 space-y-3 leading-relaxed">
          <p>「恐懼時要貪婪」不是逢跌就買，而是等市場情緒極度超跌、恐慌充分釋放、風險收益比轉正的高勝率時機。三層驗證：<b className="text-slate-200">情緒溫度＋恐慌力度＋價格確認</b>。</p>
          <ul className="list-disc pl-5 space-y-1">
            <li><b className="text-slate-200">CNN 恐貪指數</b>：定義情緒極端邊界。0–24 極度恐懼是核心觀察區；缺點是訊號超前，情緒先到底、價格未必立刻止跌。</li>
            <li><b className="text-slate-200">VIX</b>：VIX 快速飆升時禁止撈底；高位拐頭、回落 5–10% 才代表殺跌動能衰竭。熊市中 VIX 會反覆衝高回落，必須搭配價格確認。</li>
            <li><b className="text-slate-200">納指結構</b>：不再創新低＋站回 20 日 EMA，完成結構修復。價格不確認，一切訊號都無效。</li>
          </ul>
          <div>
            <div className="font-semibold text-slate-200 mb-1">避險鐵律</div>
            <ol className="list-decimal pl-5 space-y-1">
              <li>主跌浪不撈底：趨勢破位、連續創新低，單純情緒超跌無效。</li>
              <li>單一指標不出手：只有情緒、沒有價格確認，極易抄在半山腰。</li>
              <li>區分反彈與反轉：只抓階段性修復行情，不判斷長線趨勢，嚴格停損停利。</li>
              <li>留意息率與基本面：10 年期美債息持續上行、盈利預期下修時，情緒再恐慌也可能續跌。</li>
            </ol>
          </div>
          <p className="text-xs text-slate-500">震盪調整市策略最強；熊市主跌浪策略失效。CNN 指數本身已包含 VIX 因子，因此用價格結構做第三層獨立過濾。</p>
        </div>
      </CollapsibleCard>
    </div>
  );
}

function TradeList({ trades }: { trades: BacktestTrade[] }) {
  if (trades.length === 0) return <div className="text-xs text-slate-500 mt-3">此參數下回測期間沒有出現共振訊號。</div>;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-xs min-w-[480px]">
        <thead>
          <tr className="text-slate-500">
            <th className="text-left font-normal py-1">訊號日</th>
            <th className="text-right font-normal">納指</th>
            <th className="text-right font-normal">CNN</th>
            <th className="text-right font-normal">1 個月</th>
            <th className="text-right font-normal">3 個月</th>
            <th className="text-right font-normal">6 個月</th>
            <th className="text-right font-normal">主跌浪</th>
          </tr>
        </thead>
        <tbody>
          {[...trades].reverse().map(t => (
            <tr key={t.date} className="border-t border-slate-800">
              <td className="py-1 text-slate-300">{t.date}</td>
              <td className="text-right text-slate-400">{t.entry.toFixed(0)}</td>
              <td className="text-right text-slate-400">{t.cnn?.toFixed(0)}</td>
              <td className={`text-right ${pctColor(t.ret1m)}`}>{fmtPct(t.ret1m)}</td>
              <td className={`text-right ${pctColor(t.ret3m)}`}>{fmtPct(t.ret3m)}</td>
              <td className={`text-right ${pctColor(t.ret6m)}`}>{fmtPct(t.ret6m)}</td>
              <td className="text-right">{t.downtrend ? '⛔' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
