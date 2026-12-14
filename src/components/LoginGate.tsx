import { useEffect, useState } from 'react';

// The password is checked on the server (api/login.ts) against the Vercel env var
// SITE_PASSWORD; a successful login sets an HttpOnly session cookie.
const OLD_AUTH_KEY = 'stockiq_auth_v1';

type Status = 'checking' | 'in' | 'out';

export function LoginGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('checking');
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    localStorage.removeItem(OLD_AUTH_KEY);
    let cancelled = false;
    fetch('/api/login', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => { if (!cancelled) setStatus(r.ok ? 'in' : 'out'); })
      .catch(() => { if (!cancelled) setStatus('out'); });
    return () => { cancelled = true; };
  }, []);

  if (status === 'in') return <>{children}</>;
  if (status === 'checking') {
    return <div className="min-h-screen bg-[#060e1a]" />;
  }

  const submit = async () => {
    if (busy || !input) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: input }),
      });
      if (r.ok) {
        setStatus('in');
        return;
      }
      setError(r.status === 503 ? '伺服器尚未設定密碼，請稍後再試' : '密碼錯誤，請再試一次');
      setInput('');
    } catch {
      setError('連線失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#060e1a] px-4">
      <div className="bg-[#0c1628] rounded-2xl border border-slate-700/40 p-8 w-full max-w-sm shadow-[0_24px_80px_rgba(0,0,0,0.8)]">
        <div className="text-center mb-7">
          <div className="text-4xl mb-3">📊</div>
          <h1 className="text-2xl font-bold bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent">
            StockIQ
          </h1>
          <p className="text-xs text-slate-600 mt-1.5">個人股票分析工具</p>
        </div>

        <div className="space-y-3">
          <input
            autoFocus
            type="password"
            value={input}
            onChange={e => { setInput(e.target.value); setError(null); }}
            onKeyDown={e => e.key === 'Enter' && submit()}
            placeholder="請輸入密碼"
            className={`w-full bg-slate-800/70 border rounded-xl px-4 py-3 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none transition-all ${
              error
                ? 'border-red-600/60 focus:border-red-500/60'
                : 'border-slate-700/60 focus:ring-1 focus:ring-blue-500/60 focus:border-blue-600/50'
            }`}
          />

          {error && (
            <p className="text-xs text-red-400 text-center">{error}</p>
          )}

          <button
            onClick={submit}
            disabled={busy}
            className="w-full bg-gradient-to-b from-blue-500 to-blue-700 hover:from-blue-400 hover:to-blue-600 text-white py-3 rounded-xl text-sm font-semibold transition-all shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_0_16px_rgba(59,130,246,0.35)] border border-blue-400/20"
          >
            {busy ? '驗證中…' : '進入'}
          </button>
        </div>

        <div className="mt-5 space-y-2">
          <p className="text-[11px] text-slate-600 text-center leading-relaxed">
            ⚠️ 本工具僅供學習與參考，所有資料均有延遲，<br />不構成任何投資建議，請自行評估風險。
          </p>
          <p className="text-[11px] text-slate-700 text-center">
            Made by <span className="text-slate-500 font-medium">zoezomi</span>
          </p>
        </div>
      </div>
    </div>
  );
}
