/**
 * SiliconBench 右サイドバー（PCスティッキー / モバイル下配置）向け収益・計算機ルーティング設定。
 * すべてのアフィリエイト導線は /go/<slug> + trackingPixelUrl のみを許可し、生URLを露出しない。
 */
import affiliateLinks from '../data/affiliateLinks.json' with { type: 'json' };
import { getLocalizedAffiliateMeta } from './affiliateI18n.js';

const NO_SIDEBAR_PATHS = new Set([
  '/about/',
  '/privacy/',
  '/contact/',
  '/disclaimer/',
  '/404.html',
  '/404/',
  '/en/about/',
  '/en/privacy/',
  '/en/contact/',
  '/en/disclaimer/',
]);

const CALCULATOR_POOL = {
  speedKv: {
    ja: {
      path: '/tools/apple-silicon-llm-speed-kv-calculator/',
      title: '推論速度・KVキャッシュ計算機',
      desc: '4k〜128k文脈での必要RAMとtok/sを試算',
      badge: '速度/KV',
    },
    en: {
      path: '/en/tools/apple-silicon-llm-speed-kv-calculator/',
      title: 'LLM Speed & KV Cache Calculator',
      desc: 'Model tok/s & context RAM up to 128K',
      badge: 'Speed/KV',
    },
  },
  apiVsMac: {
    ja: {
      path: '/tools/llm-api-vs-mac-mini-breakeven-calculator/',
      title: 'API課金 vs Mac損益分岐計算機',
      desc: 'クラウドAPI月額と買い切り回収月を比較',
      badge: '損益分岐',
    },
    en: {
      path: '/en/tools/llm-api-vs-mac-mini-breakeven-calculator/',
      title: 'API vs Mac Mini Break-Even Calc',
      desc: 'Compare API billing vs local hardware payback',
      badge: 'ROI Calc',
    },
  },
  vpsTco: {
    ja: {
      path: '/tools/vps-vs-local-mac-cost-calculator/',
      title: '国内VPS 5社 vs Mac TCO計算機',
      desc: '電気代込みの36ヶ月総コストと分岐月',
      badge: 'VPS比較',
    },
    en: {
      path: '/en/tools/vps-vs-local-mac-cost-calculator/',
      title: 'VPS vs Local Mac TCO Calculator',
      desc: '36-month electricity & VPS host comparison',
      badge: 'VPS TCO',
    },
  },
  ssdTransfer: {
    ja: {
      path: '/tools/mac-mini-llm-ssd-usb4-transfer-calculator/',
      title: 'USB4 SSD モデル転送時間計算機',
      desc: '40Gbps vs 10Gbps落下時の読込差を試算',
      badge: 'SSD転送',
    },
    en: {
      path: '/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/',
      title: 'USB4 vs Gen2x2 SSD Transfer Calc',
      desc: 'Quantify model load speeds on Mac',
      badge: 'SSD Speed',
    },
  },
  vramPower: {
    ja: {
      path: '/tools/apple-silicon-llm-calculator/',
      title: 'VRAM容量・電気代シミュレーター',
      desc: '16GB〜64GB別の動作判定と年間電力費',
      badge: '容量/電気',
    },
    en: {
      path: '/en/tools/apple-silicon-llm-calculator/',
      title: 'VRAM & Power Cost Simulator',
      desc: 'Fit verdict & electricity from 16GB–64GB',
      badge: 'VRAM/Cost',
    },
  },
};

const OFFER_META = {
  'rakuten-m4-mac-mini': {
    ja: { badge: 'ハードウェア本命', summary: 'M4 16GB基準の実測（27B Q2_0 16.21 tok/s）を軸に比較できる主力機。' },
    en: { badge: 'Primary Host', summary: 'Compare M4 hardware pricing around our 16.21 tok/s 16GB empirical baseline.' },
  },
  'xserver-vps': {
    ja: { badge: '高コスパVPS', summary: '月額1,265円〜・NVMe SSD。Bot・Webhook受付を外へ逃がす定番構成。' },
    en: { badge: 'Fast NVMe VPS', summary: 'Public webhook & bot isolation from JPY 1,265/mo to keep desktop ports shut.' },
  },
  'ablenet-vps': {
    ja: { badge: '10日無料試用', summary: '稼働実績99.99%以上・無料お試し付きで常時稼働テストから本番移行可能。' },
    en: { badge: '10-Day Free Trial', summary: 'Test persistent bot endpoints risk-free with 99.99%+ Tokyo uptime.' },
  },
  'kagoya-vps': {
    ja: { badge: '日額課金VPS', summary: '初期費用無料＆使った日数課金。負荷超過時の退避・短期実験向き。' },
    en: { badge: 'Daily Billing VPS', summary: 'Zero setup fee with daily ceiling for bursty sandbox or staging nodes.' },
  },
  'owc-express-1m2': {
    ja: { badge: 'USB4 40Gbps', summary: 'Gen 2x2の10Gbps落ちを避け、複数GGUFモデルを高速ロードする定番ケース。' },
    en: { badge: '40Gbps USB4 Case', summary: 'Avoid the macOS 10Gbps USB 3.2 trap and protect internal SSD swap margin.' },
  },
  'ugreen-usb4-nvme-case': {
    ja: { badge: 'USB4 外付け', summary: '40Gbps対応NVMeエンクロージャ。大容量ウェイトの退避・持ち運びに適性。' },
    en: { badge: 'USB4 Enclosure', summary: 'Store multi-version GGUF weights externally without touching OS flash.' },
  },
  'apc-br550s-ups': {
    ja: { badge: '正弦波UPS', summary: '24時間無停止ノードの瞬停・電圧低下からSQLite WALとSSDを保護。' },
    en: { badge: 'Sine-Wave UPS', summary: 'Protect unattended Mac mini batch queues against sudden grid brownouts.' },
  },
};

function selectCalculatorKeys(canonicalPath) {
  const p = canonicalPath.toLowerCase();
  if (p.includes('nvme') || p.includes('ssd') || p.includes('accessories')) {
    return ['ssdTransfer', 'speedKv', 'vramPower'];
  }
  if (p.includes('vps') || p.includes('24x7') || p.includes('git') || p.includes('laravel') || p.includes('cloudflare')) {
    return ['vpsTco', 'apiVsMac', 'vramPower'];
  }
  if (p.includes('compatibility') || p.includes('kv-cache') || p.includes('oom') || p.includes('matrix') || p.includes('ollama')) {
    return ['speedKv', 'apiVsMac', 'vramPower'];
  }
  return ['apiVsMac', 'vpsTco', 'speedKv'];
}

function selectOfferKeys(canonicalPath) {
  const p = canonicalPath.toLowerCase();
  if (p.includes('nvme') || p.includes('ssd-usb4') || p.includes('accessories')) {
    return ['owc-express-1m2', 'ugreen-usb4-nvme-case'];
  }
  if (p.includes('vps') || p.includes('cloudflare') || p.includes('git') || p.includes('laravel') || p.includes('sandbox')) {
    return ['xserver-vps', 'ablenet-vps'];
  }
  if (p.includes('24x7') || p.includes('endurance')) {
    return ['apc-br550s-ups', 'rakuten-m4-mac-mini'];
  }
  if (p.includes('70b') || p.includes('max-128gb') || p.includes('max-64gb')) {
    return ['rakuten-m4-mac-mini', 'kagoya-vps'];
  }
  return ['rakuten-m4-mac-mini', 'xserver-vps'];
}

/**
 * パスと言語に応じたサイドバー設定（計算機2件・/go/比較カード2件）を返す。
 */
export function getSidebarConfig(canonicalPath = '/', lang = 'ja') {
  const normalizedPath = canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`;
  if (NO_SIDEBAR_PATHS.has(normalizedPath)) {
    return { showSidebar: false, calculators: [], offers: [] };
  }

  const locale = lang === 'en' ? 'en' : 'ja';
  const calcKeys = selectCalculatorKeys(normalizedPath);
  const calculators = calcKeys
    .map((key) => CALCULATOR_POOL[key][locale])
    .filter((item) => item.path !== normalizedPath)
    .slice(0, 2);

  const offerKeys = selectOfferKeys(normalizedPath);
  const offers = offerKeys
    .map((key) => {
      const entry = affiliateLinks[key];
      if (!entry || !entry.isAffiliate) return null;
      const localized = getLocalizedAffiliateMeta(key, entry, locale);
      const copy = OFFER_META[key]?.[locale] ?? { badge: 'PR', summary: localized.name };
      return {
        key,
        name: localized.name,
        buttonText: localized.buttonText,
        badge: copy.badge,
        summary: copy.summary,
        href: `/go/${key}`,
        trackingPixelUrl: entry.trackingPixelUrl || '',
      };
    })
    .filter(Boolean);

  return {
    showSidebar: true,
    calculators,
    offers,
  };
}
