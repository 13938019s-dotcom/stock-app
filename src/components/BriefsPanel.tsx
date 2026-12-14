import { useEffect, useState } from 'react';

const CARD = 'bg-[#0c1628] rounded-xl border border-slate-700/40 p-5 shadow-[0_4px_24px_rgba(0,0,0,0.4)]';

// Data lives in public/data/briefs.json and is written by the scheduled
// morning-brief and weekly-report routines (newest first).
export interface BriefTable {
  headers: string[];
  rows: string[][];
}

export interface BriefSection {
  title: string;
  items?: string[];
  table?: BriefTable;
}

export interface BriefEntry {
  date: string;            // YYYY-MM-DD (daily) or week-ending date (weekly)
  title: string;
  summary?: string;
  sections: BriefSection[];
}

interface BriefsData {
  daily: BriefEntry[];
  weekly: BriefEntry[];
}

type Kind = 'daily' | 'weekly';

// Renders **bold** spans inside a line of text.
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') && p.length > 4
          ? <strong key={i} className="text-slate-100 font-semibold">{p.slice(2, -2)}</strong>
          : <span key={i}>{p}</span>,
      )}
    </>
  );
}

function SectionView({ section }: { section: BriefSection }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-cyan-300">{section.title}</h3>
      {section.items && section.items.length > 0 && (
        <ul className="space-y-1.5 text-sm text-slate-300 leading-relaxed">
          {section.items.map((item, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-slate-600 shrink-0">•</span>
              <span><Inline text={item} /></span>
            </li>
          ))}
        </ul>
      )}
      {section.table && section.table.rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-700/40">
          <table className="w-full text-xs text-slate-300">
            <thead className="bg-slate-800/60 text-slate-400">
              <tr>
                {section.table.headers.map((h, i) => (
                  <th key={i} className="px-3 py-2 text-left font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.table.rows.map((row, r) => (
                <tr key={r} className="border-t border-slate-800/80">
                  {row.map((cell, c) => (
                    <td key={c} className={`px-3 py-2 align-top ${c === 0 ? 'min-w-[12rem]' : 'whitespace-nowrap'}`}>
                      <Inline text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function BriefsPanel() {
  const [data, setData] = useState<BriefsData | null>(null);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState<Kind>('daily');
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch('/data/briefs.json', { cache: 'no-store' })
      .then(r => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<BriefsData>;
      })
      .then(d => {
        if (cancelled) return;
        setData({ daily: d.daily ?? [], weekly: d.weekly ?? [] });
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  const entries = data ? data[kind] : [];
  const entry = entries[selected] ?? null;

  const KIND_BTN = (active: boolean) =>
    `px-3 py-1 text-sm rounded-md transition-all font-medium ${
      active
        ? 'bg-gradient-to-b from-blue-500 to-blue-700 text-white border border-blue-400/20'
        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/40'
    }`;

  return (
    <div className="space-y-4">
      <div className={`${CARD} flex items-center justify-between gap-3 flex-wrap`}>
        <div>
          <h2 className="text-lg font-bold text-slate-100">📰 每日早報</h2>
          <p className="text-xs text-slate-500 mt-0.5">每天早上自動更新的財經早報，以及每週六的投資組合週報</p>
        </div>
        <div className="flex gap-0.5 bg-slate-800/60 rounded-lg p-0.5 border border-slate-700/30">
          <button onClick={() => { setKind('daily'); setSelected(0); }} className={KIND_BTN(kind === 'daily')}>
            財經早報
          </button>
          <button onClick={() => { setKind('weekly'); setSelected(0); }} className={KIND_BTN(kind === 'weekly')}>
            投資週報
          </button>
        </div>
      </div>

      {failed && (
        <div className={`${CARD} text-sm text-red-300`}>早報資料載入失敗，請稍後重新整理。</div>
      )}

      {!failed && !data && (
        <div className={`${CARD} text-center text-slate-500 text-sm animate-pulse`}>正在載入…</div>
      )}

      {data && entries.length === 0 && (
        <div className={`${CARD} text-center text-slate-500 text-sm`}>
          {kind === 'daily' ? '還沒有早報，第一份會在下一次早上排程跑完後出現。' : '還沒有週報，第一份會在下一個週六早上出現。'}
        </div>
      )}

      {data && entries.length > 0 && (
        <div className="grid gap-4 md:grid-cols-[11rem_1fr]">
          <div className={`${CARD} p-2 md:max-h-[70vh] md:overflow-y-auto`}>
            <div className="flex md:flex-col gap-1 overflow-x-auto">
              {entries.map((e, i) => (
                <button
                  key={`${e.date}-${i}`}
                  onClick={() => setSelected(i)}
                  className={`text-left px-3 py-1.5 rounded-md text-xs whitespace-nowrap transition-all ${
                    i === selected ? 'bg-blue-900/50 text-blue-200 border border-blue-700/40' : 'text-slate-400 hover:bg-slate-800/60'
                  }`}
                >
                  {e.date}
                </button>
              ))}
            </div>
          </div>

          {entry && (
            <article className={`${CARD} space-y-5`}>
              <header className="space-y-1">
                <div className="text-xs text-slate-500">{entry.date}</div>
                <h2 className="text-lg font-bold text-slate-100">{entry.title}</h2>
                {entry.summary && <p className="text-sm text-slate-400"><Inline text={entry.summary} /></p>}
              </header>
              {entry.sections.map((s, i) => <SectionView key={i} section={s} />)}
              <p className="text-[11px] text-slate-600 pt-2 border-t border-slate-800">
                內容由排程自動整理自公開網頁，數字以各來源標示的日期為準；僅供參考，不構成投資建議。
              </p>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
