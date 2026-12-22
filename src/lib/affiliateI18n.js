/**
 * アフィリエイト・参照リンク用の英語圏向けローカライズ表記マップ。
 * 英語ページ（/en/*）で日本語の製品名や CTA ボタン文言が混入しないよう一元管理する。
 */

export const EN_AFFILIATE_COPY = {
  'm4-mac-mini': {
    name: 'Mac mini Official Lineup (Current Apple Store: M6 from JPY 149,800; M4 launch ref. $599 / JPY 94,800+)',
    buttonText: 'View Current Mac mini (M6) on Apple',
  },
  'external-nvme-ssd': {
    name: 'External NVMe SSD (USB4 / Thunderbolt 4)',
    buttonText: 'Check Crucial Portable SSD Specs',
  },
  'watt-checker-power-strip': {
    name: 'Wall Outlet Watt Meter & Surge Strip',
    buttonText: 'Check Power Meter Specs',
  },
  'vps-hosting': {
    name: 'ConoHa VPS (Public Endpoint / Self-Host Reference)',
    buttonText: 'View ConoHa VPS Official Plans',
  },
  'cloud-gpu': {
    name: 'Cloud GPU (RunPod Spot Compute)',
    buttonText: 'Check RunPod GPU Pricing',
  },
  'proton-privacy': {
    name: 'Proton (Encrypted AI Chat & Security Suite)',
    buttonText: 'Explore Proton Privacy Tools',
  },
  'sakura-vps': {
    name: 'Sakura VPS (Japan DC / Packet Filter)',
    buttonText: 'View Sakura VPS Official Plans',
  },
  'kagoya-vps': {
    name: 'KAGOYA CLOUD VPS (2GB cap JPY 770 / 4GB cap JPY 1,760, Daily Billing)',
    buttonText: 'View KAGOYA CLOUD VPS Plans',
  },
  'muumuu-domain': {
    name: 'Muumuu Domain (Self-Hosted Custom Domains)',
    buttonText: 'Check Domain Availability',
  },
  'xserver-vps': {
    name: 'XServer VPS (2GB / 3 vCPU NVMe from JPY 1,265/mo on 36-mo term; JPY 1,980 1-mo)',
    buttonText: 'View XServer VPS Official Plans',
  },
  'xserver-vps-cloud': {
    name: 'XServer VPS Cloud (4GB+, from JPY 2,480/mo 1-mo; signups temporarily paused 2026-12-22)',
    buttonText: 'View XServer VPS Cloud Plans',
  },
  'ablenet-vps': {
    name: 'ABLENET VPS (99.99%+ Uptime / 10-Day Free Trial)',
    buttonText: 'Start 10-Day Free Trial on ABLENET',
  },
  'rakuten-m4-mac-mini': {
    name: 'Apple M4 Mac mini (16GB / 24GB / 32GB — Rakuten)',
    buttonText: 'Compare M4 Mac mini Stock on Rakuten',
  },
  'rakuten-usb4-nvme-case': {
    name: 'USB4 External M.2 NVMe Enclosure (40Gbps — Rakuten)',
    buttonText: 'Check USB4 Enclosures on Rakuten',
  },
  'rakuten-nvme-ssd-2tb': {
    name: '2TB PCIe Gen4 M.2 NVMe SSD (Rakuten)',
    buttonText: 'Compare 2TB NVMe SSDs on Rakuten',
  },
  'rakuten-apc-ups': {
    name: 'APC Uninterruptible Power Supply (UPS — Rakuten)',
    buttonText: 'Check APC UPS Units on Rakuten',
  },
  'mac-mini-2026-m6': {
    name: 'Apple 2026 Mac mini M6 (16GB / 256GB — Unmeasured Ref)',
    buttonText: 'View Mac mini M6 on Amazon Japan',
  },
  'mac-mini-m4-refurb': {
    name: 'Apple Mac mini 2024 Certified Refurbished (M4 / 16GB / 512GB)',
    buttonText: 'View M4 Refurbished on Amazon Japan',
  },
  'ugreen-mac-mini-dock': {
    name: 'UGREEN Mac mini Dock with Built-In M.2 NVMe Slot',
    buttonText: 'View UGREEN Dock on Amazon Japan',
  },
  'ugreen-usb4-nvme-case': {
    name: 'UGREEN M.2 NVMe Enclosure (USB4 / 40Gbps)',
    buttonText: 'View UGREEN USB4 Case on Amazon Japan',
  },
  'owc-express-1m2': {
    name: 'OWC Express 1M2 (Finned Aluminum USB4 40Gbps Enclosure)',
    buttonText: 'View OWC Express 1M2 on Amazon Japan',
  },
  'nextorage-nx-p4se-1tb': {
    name: 'Nextorage Portable SSD NX-P4SE 1TB (USB4)',
    buttonText: 'View Nextorage 1TB on Amazon Japan',
  },
  'tapo-p110m-plug': {
    name: 'TP-Link Tapo P110M (Energy-Monitoring Smart Plug)',
    buttonText: 'View Tapo P110M on Amazon Japan',
  },
  'apc-br550s-ups': {
    name: 'APC BR550S-JP E Sine-Wave UPS (550VA / 330W)',
    buttonText: 'View APC BR550S on Amazon Japan',
  },
  'cyberpower-cpj500-ups': {
    name: 'CyberPower CPJ500 Sine-Wave UPS (500VA / 300W)',
    buttonText: 'View CyberPower CPJ500 on Amazon Japan',
  },
};

/**
 * 言語設定に応じた製品名・CTAボタン文言を返す。
 */
export function getLocalizedAffiliateMeta(slug, entry, lang = 'ja') {
  if (lang === 'en' && EN_AFFILIATE_COPY[slug]) {
    return {
      name: EN_AFFILIATE_COPY[slug].name,
      buttonText: EN_AFFILIATE_COPY[slug].buttonText,
    };
  }
  return {
    name: entry?.name || slug,
    buttonText: entry?.buttonText || slug,
  };
}
