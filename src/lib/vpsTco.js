// ローカル Mac mini (M4) 購入 vs 国内クラウド VPS の総保有コスト（TCO）試算ロジック
// ページ（日本語 / 英語）と pytest 経由の node テストの両方から読み込む純粋関数モジュール。
// 料金はすべて「参考目安（税込・全社1ヶ月契約基準・2026-12-22 時点の公開情報をもとにした概算）」であり、
// 最新価格・キャンペーン価格・新規受付状況は各社公式サイトで確認する前提とする。

// 円 → ドル換算に使う固定レート（参考値）
export const FX_JPY_PER_USD = 150;

// 用途ごとの前提条件
// - vpsTier: VPS 側で必要になるメモリ帯
// - loadW: Mac mini を該当用途で稼働させたときの平均消費電力目安（W）
export const USE_CASES = {
  bot: { vpsTier: '2gb', loadW: 8, labelJa: '常駐Bot・定期バッチ', labelEn: 'Always-on bot / cron jobs' },
  web: { vpsTier: '4gb', loadW: 12, labelJa: 'Webアプリ・API公開', labelEn: 'Web app / public API' },
  llm: { vpsTier: '16gb', loadW: 26, labelJa: 'ローカルLLM推論', labelEn: 'Local LLM inference' },
};

// 稼働時間外のアイドル（待機）消費電力目安（W）。既存 VRAM 計算機と同じ 6W を採用
export const IDLE_W = 6;

// 1ヶ月の平均日数
export const DAYS_PER_MONTH = 30.4;

// Mac mini (M4) 本体価格の参考値（M4 Mac mini の発売時 Apple 直販参考価格。現行の Apple 公式販売は M6 モデル 149,800円〜 へ移行済み・確認日: 2026-12-22）
export const MAC_MODELS = {
  16: { jpy: 94800, usd: 599, labelJa: 'M4 Mac mini 16GB', labelEn: 'M4 Mac mini 16GB' },
  24: { jpy: 124800, usd: 799, labelJa: 'M4 Mac mini 24GB', labelEn: 'M4 Mac mini 24GB' },
  32: { jpy: 154800, usd: 999, labelJa: 'M4 Mac mini 32GB', labelEn: 'M4 Mac mini 32GB' },
};

// 国内 VPS 5社のメモリ帯別・参考月額（円 / 税込・1ヶ月契約基準・2026-12-22 確認）
// slug は src/data/affiliates.json のキーと一致させる（ConoHa は非アフィリエイトの vps-hosting）
export const VPS_PROVIDERS = [
  {
    slug: 'ablenet-vps',
    name: 'ABLENET VPS',
    noteJa: '稼働率99.99%以上（公式表示）・最大10日間無料お試し',
    noteEn: '99.99%+ uptime (published figure), up to 10-day free trial',
    monthlyJpy: { '2gb': 1800, '4gb': 3500, '16gb': 13000 },
  },
  {
    slug: 'xserver-vps-cloud',
    name: 'XServer VPS',
    noteJa: '比較用の参考月額（1ヶ月契約・税込・2026-12-22 確認）。XServer VPS は 2026年12月28日 14:00 以降、新規受付を一時停止（2027年3月1日再開予定／4GB以上は先行停止中）。表示額は XServer VPS の参考値で、下の広告リンクは料金体系の異なる代替サービス XServer VPS クラウド向けです。',
    noteEn: 'Reference monthly fee for comparison (1-mo contract, tax incl., verified 2026-12-22). XServer VPS pauses new signups from 2026-12-28 14:00 JST (scheduled to resume 2027-03-01; 4GB+ already paused). The price shown is for XServer VPS; the partner link below goes to the alternative XServer VPS Cloud service.',
    monthlyJpy: { '2gb': 1980, '4gb': 2200, '16gb': 9500 },
  },
  {
    slug: 'sakura-vps',
    name: 'さくらのVPS',
    nameEn: 'Sakura VPS',
    noteJa: '石狩・東京・大阪DC・パケットフィルタ標準',
    noteEn: 'Ishikari / Tokyo / Osaka DCs, packet filter included',
    monthlyJpy: { '2gb': 1738, '4gb': 3520, '16gb': 13200 },
  },
  {
    slug: 'kagoya-vps',
    name: 'KAGOYA CLOUD VPS',
    noteJa: '2GB 月額上限770円 / 4GB 月額上限1,760円（日額課金・税込／2026-12-22 公式表示）・初期費用無料',
    noteEn: '2GB monthly cap JPY 770 / 4GB monthly cap JPY 1,760 (daily billing, tax incl., verified 2026-12-22), zero setup fee',
    monthlyJpy: { '2gb': 770, '4gb': 1760, '16gb': 8800 },
  },
  {
    slug: 'vps-hosting',
    name: 'ConoHa VPS',
    noteJa: '時間課金対応・管理画面から素早く増減',
    noteEn: 'Hourly billing, quick resize from the console',
    monthlyJpy: { '2gb': 2033, '4gb': 3969, '16gb': 15730 },
  },
];

/** 通貨に応じた VPS 月額（円 or ドル）を返す */
export function vpsMonthly(provider, tier, currency) {
  const jpy = provider.monthlyJpy[tier];
  return currency === 'USD' ? Math.round((jpy / FX_JPY_PER_USD) * 100) / 100 : jpy;
}

/** Mac mini の月間消費電力量（kWh）を返す */
export function macMonthlyKwh(useCase, hoursPerDay) {
  const uc = USE_CASES[useCase];
  const h = Math.min(24, Math.max(0, hoursPerDay));
  const wattHoursPerDay = h * uc.loadW + (24 - h) * IDLE_W;
  return (wattHoursPerDay / 1000) * DAYS_PER_MONTH;
}

/**
 * 損益分岐月（Mac 購入の累計コストが VPS 累計コストを下回る最初の月）を返す。
 * VPS 月額が Mac の月間電気代以下なら永久に元が取れないため null を返す。
 */
export function breakEvenMonth(macPrice, macPowerMonthly, vpsMonthlyCost) {
  const monthlyGap = vpsMonthlyCost - macPowerMonthly;
  if (monthlyGap <= 0) return null;
  return Math.ceil(macPrice / monthlyGap);
}

/**
 * 入力条件から TCO 試算結果一式を計算する。
 * @param {{months:number, hoursPerDay:number, useCase:string, rate:number, macPrice:number, currency:'JPY'|'USD', vpsSlug:string}} input
 */
export function computeTco(input) {
  const { months, hoursPerDay, useCase, rate, macPrice, currency, vpsSlug } = input;
  const uc = USE_CASES[useCase];
  const kwh = macMonthlyKwh(useCase, hoursPerDay);
  const macPowerMonthly = kwh * rate;
  const macTotal = macPrice + macPowerMonthly * months;

  const providers = VPS_PROVIDERS.map((p) => {
    const monthly = vpsMonthly(p, uc.vpsTier, currency);
    const total = monthly * months;
    const be = breakEvenMonth(macPrice, macPowerMonthly, monthly);
    return {
      slug: p.slug,
      monthly,
      total,
      breakEven: be,
      // 期間内に Mac が元を取れない = この期間なら VPS の方が安い
      vpsCheaper: total < macTotal,
      diff: total - macTotal,
    };
  });

  const selected = providers.find((p) => p.slug === vpsSlug) ?? providers[0];
  const cheapest = providers.reduce((a, b) => (b.total < a.total ? b : a));

  return {
    tier: uc.vpsTier,
    kwh,
    macPowerMonthly,
    macTotal,
    providers,
    selected,
    cheapest,
    verdict: selected.vpsCheaper ? 'vps' : 'mac',
  };
}

/** グラフ描画用に 0〜months ヶ月の累計コスト系列を返す */
export function cumulativeSeries(macPrice, macPowerMonthly, vpsMonthlyCost, months) {
  const points = [];
  for (let m = 0; m <= months; m += 1) {
    points.push({ month: m, mac: macPrice + macPowerMonthly * m, vps: vpsMonthlyCost * m });
  }
  return points;
}
