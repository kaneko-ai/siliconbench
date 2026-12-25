/**
 * Pure-SVG benchmark bar charts & cost-performance scatter plot definitions
 * for every comparison / benchmark / dataset subpage without an existing chart.
 * All numbers strictly match SSOT (M4 16GB measured baseline, vpsTco.js, and article specs).
 */

export const ARTICLE_VIZ_CATALOG = {
  '/apple-silicon-llm-matrix/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: 'メモリ容量別の実用モデル上限（GiB目安） vs 代表モデル重み',
        unit: 'GiB',
        max: 75,
        marker: { value: 12.42, label: '16GB実測上限 12.42 GiB', color: '#991b1b' },
        note: '緑＝M4 16GB実測（Metal上限12.42 GiB / Bonsai 27B Q2_0 7.37 GiB）。その他は公開仕様ベースの推定上限・モデル容量です。',
        rows: [
          { label: 'Gemma 4 12B (重み)', value: 7.1, text: '7.1 GB（16GB圏）', color: '#0369a1' },
          { label: 'Bonsai 27B Q2 (実測)', value: 7.37, text: '7.37 GiB（16GB実測）', color: '#065f46' },
          { label: 'Qwen3.6 35B-A3B', value: 13.9, text: '13.9 GB（24–32GB）', color: '#92400e' },
          { label: 'Muse Glimmer 30B', value: 19.6, text: '19.6 GB（32GB推奨）', color: '#92400e' },
          { label: 'Strata Q2_0 (Mac最小)', value: 46.0, text: '46 GB（64GB推奨）', color: '#334155' },
          { label: 'Qwen3.8 Flash Next', value: 70.1, text: '70.1 GB〜（128GB+）', color: '#991b1b' },
        ],
      },
      {
        type: 'bar',
        title: 'ユニファイドメモリ容量別の実用モデル許容帯（OS・KV余白込み目安）',
        unit: 'GB',
        max: 52,
        note: '16GB機の実測Metal上限（12.42 GiB）を基準に、KV余白を確保した安全ラインを示します。',
        rows: [
          { label: '8 GB（最小構成）', value: 4, text: '〜4 GB（3B–7B）', color: '#991b1b' },
          { label: '16 GB（実測基準）', value: 9, text: '〜9 GB（12.42 GiB実測上限）', color: '#065f46' },
          { label: '24 GB（増設・推算）', value: 16, text: '〜16 GB（推定）', color: '#0369a1' },
          { label: '32 GB（上位・推算）', value: 24, text: '〜24 GB（推定）', color: '#0369a1' },
          { label: '64 GB（Studio・推算）', value: 46, text: '〜46 GB（推定）', color: '#0f172a' },
        ],
      },
    ],
  },

  '/data/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: '一次実測：最適化前後の Decode 速度（tok/s）と連続耐久安定性',
        unit: 'tok/s',
        max: 20,
        note: 'Apple M4 Mac mini (16GB, macOS 27.2.1) 実機計測。すべて data_class = empirical_measured のみ描画しています。',
        rows: [
          { label: 'Before（標準設定）', value: 10.30, text: '10.30 tok/s（基準）', color: '#475569' },
          { label: 'Stock最適化', value: 15.53, text: '15.53 tok/s（+50.8%）', color: '#0369a1' },
          { label: 'M4専用カスタム', value: 16.21, text: '16.21 tok/s（+57.4%）', color: '#065f46' },
          { label: '耐久 1K帯 (50回)', value: 17.67, text: '17.67 tok/s（熱警告0）', color: '#065f46' },
          { label: '耐久 4K帯 (50回)', value: 16.14, text: '16.14 tok/s（熱警告0）', color: '#0369a1' },
          { label: '耐久 8K帯 (50回)', value: 15.11, text: '15.11 tok/s（熱警告0）', color: '#0f172a' },
        ],
      },
      {
        type: 'bar',
        title: '一次実測：Dirty Malloc Large ヒープ削減（MB）— 低いほど16GBで安定',
        unit: 'MB',
        max: 2600,
        note: '--cache-ram 0 --no-webui --no-slots により物理フットプリントも 2.840 GB → 0.897 GB（-68.4%）へ縮小。',
        rows: [
          { label: 'Before（RAMキャッシュ）', value: 2374, text: '2,374 MB', color: '#991b1b' },
          { label: 'Stock最適化', value: 213, text: '213 MB（-91.0%）', color: '#0369a1' },
          { label: 'M4専用カスタム', value: 236, text: '236 MB（-90.1%）', color: '#065f46' },
        ],
      },
    ],
  },

  '/en/data/': {
    lang: 'en',
    charts: [
      {
        type: 'bar',
        title: 'Empirical Decode Speed (tok/s): Tuning & 150-Round Stability',
        unit: 'tok/s',
        max: 20,
        note: 'Direct measurements on Apple M4 Mac mini (16GB, macOS 27.2.1). Empirical records only (0 estimates mixed).',
        rows: [
          { label: 'Before (default)', value: 10.30, text: '10.30 tok/s (baseline)', color: '#475569' },
          { label: 'Stock tuned', value: 15.53, text: '15.53 tok/s (+50.8%)', color: '#0369a1' },
          { label: 'Custom M4 build', value: 16.21, text: '16.21 tok/s (+57.4%)', color: '#065f46' },
          { label: 'Endurance 1K (50x)', value: 17.67, text: '17.67 tok/s (0 alerts)', color: '#065f46' },
          { label: 'Endurance 4K (50x)', value: 16.14, text: '16.14 tok/s (0 alerts)', color: '#0369a1' },
          { label: 'Endurance 8K (50x)', value: 15.11, text: '15.11 tok/s (0 alerts)', color: '#0f172a' },
        ],
      },
      {
        type: 'bar',
        title: 'Empirical Dirty Malloc Large Heap (MB) — Lower Is Safer on 16GB',
        unit: 'MB',
        max: 2600,
        note: 'Physical footprint also dropped from 2.840 GB to 0.897 GB (-68.4%) with --cache-ram 0 --no-webui --no-slots.',
        rows: [
          { label: 'Before (RAM cache)', value: 2374, text: '2,374 MB', color: '#991b1b' },
          { label: 'Stock tuned', value: 213, text: '213 MB (-91.0%)', color: '#0369a1' },
          { label: 'Custom M4 build', value: 236, text: '236 MB (-90.1%)', color: '#065f46' },
        ],
      },
    ],
  },

  '/articles/apple-silicon-llm-kv-cache-quantization-context-guide/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: '27B Q2_0（重み7.37 GiB）＋文脈長別KVの所要RAM目安 vs 12.42 GiB実測上限',
        unit: 'GiB',
        max: 16.5,
        marker: { value: 12.42, label: 'M4 16GB実測上限 12.42 GiB', color: '#991b1b' },
        note: '重み7.37 GiB・Metal上限12.42 GiBは実測値。KV量子化（q8_0/q4_0）時の圧縮メモリは理論目安です。',
        rows: [
          { label: '4K / FP16 KV (目安)', value: 9.05, text: '9.05 GiB（安全圏）', color: '#065f46' },
          { label: '8K / FP16 KV (目安)', value: 9.93, text: '9.93 GiB（余白あり）', color: '#065f46' },
          { label: '16K / FP16 KV (目安)', value: 11.69, text: '11.69 GiB（上限接近）', color: '#92400e' },
          { label: '16K / q8_0 KV (目安)', value: 9.93, text: '9.93 GiB（半減で安全）', color: '#0369a1' },
          { label: '32K / FP16 KV (目安)', value: 15.21, text: '15.21 GiB（超過・崩壊）', color: '#991b1b' },
          { label: '32K / q4_0 KV (目安)', value: 9.93, text: '9.93 GiB（要品質照合）', color: '#0369a1' },
        ],
      },
    ],
  },

  '/articles/japan-vps-5-providers-comparison-bot-llm/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: '国内VPS 5社 2GB帯・参考月額（1ヶ月契約・税込／2026-12-22確認）',
        unit: '円/月',
        max: 2400,
        note: '全社1ヶ月契約の税込参考値（KAGOYAは日額課金・月額上限）。XServer VPSは2026/12/28 14:00〜2027/3/1新規受付一時停止（広告枠は代替のXServer VPS クラウド）。',
        rows: [
          { label: 'KAGOYA (2GB上限)', value: 770, text: '770円/月', color: '#065f46' },
          { label: 'さくらのVPS (2GB)', value: 1738, text: '1,738円/月', color: '#0369a1' },
          { label: 'ABLENET VPS (2GB)', value: 1800, text: '1,800円/月', color: '#0369a1' },
          { label: 'XServer VPS (2GB参考)', value: 1980, text: '1,980円/月', color: '#475569' },
          { label: 'ConoHa VPS (2GB)', value: 2033, text: '2,033円/月（非広告）', color: '#475569' },
        ],
      },
      {
        type: 'bar',
        title: '36ヶ月累計コスト比較（VPS 16GB帯 vs M4 Mac mini 16GB 発売時参考）',
        unit: '万円',
        max: 62,
        note: 'Mac mini 16GBは発売時参考 ¥94,800＋電気代約 ¥346/月×36＝約10.7万円（推算）。16GB帯VPSは長期ほど差が拡大。',
        rows: [
          { label: 'M4 Mac mini 16GB', value: 10.7, text: '約10.7万円（購入+電力）', color: '#065f46' },
          { label: 'KAGOYA (16GB/36M)', value: 31.7, text: '31.7万円（¥8,800/月）', color: '#0369a1' },
          { label: 'XServer (16GB参考)', value: 34.2, text: '34.2万円（¥9,500/月）', color: '#475569' },
          { label: 'ABLENET (16GB/36M)', value: 46.8, text: '46.8万円（¥13,000/月）', color: '#92400e' },
          { label: 'さくら (16GB/36M)', value: 47.5, text: '47.5万円（¥13,200/月）', color: '#92400e' },
          { label: 'ConoHa (16GB/36M)', value: 56.6, text: '56.6万円（¥15,730/月）', color: '#991b1b' },
        ],
      },
    ],
  },

  '/articles/laravel-for-rust-vs-php-japan-vps-5-providers-guide/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: '国内VPS 5社 4GB帯 vs 2GB帯の参考月額コスト（税込・1ヶ月契約基準）',
        unit: '円/月',
        max: 4300,
        note: '単一バイナリ化により4GB帯→2GB帯へ圧縮できると、年額で最大約2.3万円の固定費差が生まれます（当ラボ未実測・料金参考値）。',
        rows: [
          { label: 'KAGOYA 2GB (圧縮後)', value: 770, text: '770円/月（日額上限）', color: '#065f46' },
          { label: 'KAGOYA 4GB (基準)', value: 1760, text: '1,760円/月（日額上限）', color: '#475569' },
          { label: 'さくら 2GB (圧縮後)', value: 1738, text: '1,738円/月', color: '#065f46' },
          { label: 'さくら 4GB (基準)', value: 3520, text: '3,520円/月', color: '#92400e' },
          { label: 'ABLENET 2GB (圧縮後)', value: 1800, text: '1,800円/月', color: '#065f46' },
          { label: 'ConoHa 4GB (非広告)', value: 3969, text: '3,969円/月', color: '#991b1b' },
        ],
      },
    ],
  },

  '/articles/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: '主要モデル重み規模 vs M4 16GB実測上限（12.42 GiB）・RTX 5090仕様（32 GB）',
        unit: 'GiB',
        max: 270,
        marker: { value: 12.42, label: 'M4 16GB 12.42G', color: '#065f46' },
        note: '実測は Bonsai 27B Q2_0（7.37 GiB / 16.21 tok/s）と 12.42 GiB 上限のみ。Inkling 2 Mini / Qwen 3.8 / DeepSeek V4.1 は公開仕様値。',
        rows: [
          { label: 'Bonsai 27B Q2 (実測)', value: 7.37, text: '7.37 GiB（M4 16GB実測）', color: '#065f46' },
          { label: 'Inkling 2 Mini (仕様)', value: 15, text: '約15 GB目安（未実測）', color: '#0369a1' },
          { label: 'RTX 5090 VRAM (仕様)', value: 32, text: '32 GB GDDR7（公式値）', color: '#0f172a' },
          { label: 'Qwen 3.8 Flash Next', value: 70.1, text: '70.1 GB〜（128GB+）', color: '#92400e' },
          { label: 'DeepSeek V4.1 Flash', value: 259, text: '259 GB〜（単体Mac不可）', color: '#991b1b' },
        ],
      },
    ],
  },

  '/en/looped-transformer-inkling-qwen-deepseek-yasakani-rtx5090-guide/': {
    lang: 'en',
    charts: [
      {
        type: 'bar',
        title: 'Model Weight Footprint vs. M4 16GB (Measured) & RTX 5090 (Official Spec)',
        unit: 'GB',
        max: 270,
        marker: { value: 12.42, label: 'M4 16GB 12.42 GiB', color: '#065f46' },
        note: 'Only Bonsai 27B Q2_0 (7.37 GiB, 16.21 tok/s) and the 12.42 GiB ceiling are measured; all other entries are published specs.',
        rows: [
          { label: 'Bonsai 27B Q2 (Meas.)', value: 7.37, text: '7.37 GiB (M4 16GB)', color: '#065f46' },
          { label: 'Inkling 2 Mini (Spec)', value: 15, text: '~15 GB est. (unmeasured)', color: '#0369a1' },
          { label: 'RTX 5090 VRAM (Spec)', value: 32, text: '32 GB GDDR7 (official)', color: '#0f172a' },
          { label: 'Qwen 3.8 Flash Next', value: 70.1, text: '70.1 GB+ (128GB+)', color: '#92400e' },
          { label: 'DeepSeek V4.1 Flash', value: 259, text: '259 GB+ (server class)', color: '#991b1b' },
        ],
      },
    ],
  },

  '/articles/m4-mac-mini-16gb-autonomous-agent-troubleshooting-hub/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: 'M4 16GB 常駐障害対策の前後比較（Dirtyヒープ MB / 物理フットプリント GB）',
        unit: 'MB',
        max: 3100,
        note: 'Apple M4 Mac mini (16GB) 実測値。--cache-ram 0 --no-webui --no-slots 適用でヒープ -90.1%、物理常駐 -68.4%。',
        rows: [
          { label: '物理常駐 (Before)', value: 2840, text: '2.840 GB（2,840 MB）', color: '#991b1b' },
          { label: '物理常駐 (After)', value: 897, text: '0.897 GB（-68.4%）', color: '#065f46' },
          { label: 'Dirtyヒープ (Before)', value: 2374, text: '2,374 MB', color: '#92400e' },
          { label: 'Dirtyヒープ (After)', value: 236, text: '236 MB（-90.1%）', color: '#065f46' },
        ],
      },
    ],
  },

  '/articles/m4-mac-mini-ollama-llamacpp-mlx-comparison-guide/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: '当ラボ実測基点：llama.cpp（M4 16GB）最適化前後の生成速度比較（tok/s）',
        unit: 'tok/s',
        max: 20,
        note: 'Ollama・MLX単体の同条件実測は未計測。本図はM4 16GB上のllama-server一次実測基準（27B Q2_0）です。',
        rows: [
          { label: '標準本番設定 (Before)', value: 10.30, text: '10.30 tok/s', color: '#475569' },
          { label: 'Stock最適化 (After ①)', value: 15.53, text: '15.53 tok/s（+50.8%）', color: '#0369a1' },
          { label: 'M4専用設定 (After ②)', value: 16.21, text: '16.21 tok/s（+57.4%）', color: '#065f46' },
          { label: '1K帯 耐久実測中央値', value: 17.67, text: '17.67 tok/s（熱警告0）', color: '#065f46' },
        ],
      },
    ],
  },

  '/articles/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/': {
    lang: 'ja',
    charts: [
      {
        type: 'scatter',
        title: 'コスパ散布図：初期価格目安（万円） vs メモリ帯域幅（GB/s）',
        xLabel: '本体/GPU参考価格（万円・対数軸）',
        yLabel: 'GB/s',
        xMin: 8,
        xMax: 120,
        yMax: 1900,
        xTicks: [
          { value: 9.48, label: '¥9.5万' },
          { value: 39.38, label: '¥39.4万' },
          { value: 47.98, label: '¥48万' },
          { value: 94.98, label: '¥95万' },
        ],
        note: 'M4 16GBのみ実測基点（緑枠・12.42 GiB / 16.21 tok/s）。M5世代・RTX 5090は2026-12-22時点の公式仕様（未実測）。RTX 5090はGPU単体参考価格。',
        points: [
          { label: 'M4 16GB', x: 9.48, y: 120, color: '#065f46', anchor: true, sub: '実測12.4G' },
          { label: 'RTX 5090*', x: 39.38, y: 1792, color: '#991b1b', sub: '単体参考' },
          { label: 'M5 Max 36G', x: 41.98, y: 460, color: '#0369a1', sub: '公式仕様' },
          { label: 'M5 Pro 64G', x: 47.98, y: 307, color: '#0369a1', sub: '公式仕様' },
          { label: 'M5 Ultra 96G', x: 94.98, y: 1228, color: '#0f172a', sub: '公式仕様' },
        ],
      },
      {
        type: 'bar',
        title: 'メモリ帯域幅の公式仕様比較（GB/s）— 高いほど推論デコード有利',
        unit: 'GB/s',
        max: 1950,
        note: 'M4 16GB（120 GB/s）以外は未実測の公式仕様値。RTX 5090はTGP 575Wのため常時稼働時の電気代・静音性も要考慮。',
        rows: [
          { label: 'M4 16GB (実測基点)', value: 120, text: '120 GB/s（25W参考）', color: '#065f46' },
          { label: 'M5 Pro 64GB (仕様)', value: 307, text: '307 GB/s（¥479,800〜）', color: '#0369a1' },
          { label: 'M5 Max 36GB (仕様)', value: 460, text: '460 GB/s（¥419,800〜）', color: '#0369a1' },
          { label: 'M5 Ultra 96GB (仕様)', value: 1228, text: '1,228 GB/s（¥949,800〜）', color: '#0f172a' },
          { label: 'RTX 5090 32GB (仕様)', value: 1792, text: '1,792 GB/s（TGP 575W）', color: '#991b1b' },
        ],
      },
    ],
  },

  '/en/m5-mac-mini-studio-vs-m4-rtx5090-local-llm-buying-guide/': {
    lang: 'en',
    charts: [
      {
        type: 'scatter',
        title: 'Cost-Performance Scatter: Reference Price (USD) vs. Memory Bandwidth (GB/s)',
        xLabel: 'Launch / Ref Price (log scale, USD)',
        yLabel: 'GB/s',
        xMin: 500,
        xMax: 7500,
        yMax: 1900,
        xTicks: [
          { value: 599, label: '$599' },
          { value: 1999, label: '$2k' },
          { value: 3199, label: '$3.2k' },
          { value: 6299, label: '$6.3k' },
        ],
        note: 'Only M4 16GB is measured (12.42 GiB / 16.21 tok/s). M5 Pro/Max/Ultra & RTX 5090 are unmeasured official specs. RTX 5090 price is GPU-only.',
        points: [
          { label: 'M4 16GB', x: 599, y: 120, color: '#065f46', anchor: true, sub: 'Measured' },
          { label: 'RTX 5090*', x: 1999, y: 1792, color: '#991b1b', sub: 'GPU only' },
          { label: 'M5 Max 36G', x: 2699, y: 460, color: '#0369a1', sub: 'Spec' },
          { label: 'M5 Pro 64G', x: 3199, y: 307, color: '#0369a1', sub: 'Spec' },
          { label: 'M5 Ultra 96G', x: 6299, y: 1228, color: '#0f172a', sub: 'Spec' },
        ],
      },
      {
        type: 'bar',
        title: 'Official Memory Bandwidth Comparison (GB/s) — Higher Aids Token Decode',
        unit: 'GB/s',
        max: 1950,
        note: 'M5 tiers and RTX 5090 figures are unmeasured published specifications as of 2026-12-22.',
        rows: [
          { label: 'M4 16GB (Meas. base)', value: 120, text: '120 GB/s (~25W est.)', color: '#065f46' },
          { label: 'M5 Pro 64GB (Spec)', value: 307, text: '307 GB/s', color: '#0369a1' },
          { label: 'M5 Max 36GB (Spec)', value: 460, text: '460 GB/s', color: '#0369a1' },
          { label: 'M5 Ultra 96GB (Spec)', value: 1228, text: '1,228 GB/s', color: '#0f172a' },
          { label: 'RTX 5090 32GB (Spec)', value: 1792, text: '1,792 GB/s (575W TGP)', color: '#991b1b' },
        ],
      },
    ],
  },

  '/articles/mac-mini-local-llm-accessories-ssd-ups-power-guide/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: '外付けSSD 規格別の実効転送速度目安（MB/s）— Mac上のGen 2x2落下注意',
        unit: 'MB/s',
        max: 3500,
        note: 'MacはUSB 3.2 Gen 2x2（20Gbps）非対応のため約920 MB/sに落下します（規格仕様ベースの参考値・当ラボ未実測）。',
        rows: [
          { label: 'USB 3.2 Gen 2 (10Gbps)', value: 920, text: '約920 MB/s', color: '#475569' },
          { label: 'Gen 2x2 (Mac落下時)', value: 920, text: '約920 MB/s（要注意）', color: '#991b1b' },
          { label: 'USB4 / TB4 (40Gbps)', value: 3100, text: '約3,100 MB/s（約3.4倍）', color: '#065f46' },
        ],
      },
    ],
  },

  '/en/mac-mini-local-llm-accessories-ssd-ups-power-guide/': {
    lang: 'en',
    charts: [
      {
        type: 'bar',
        title: 'External SSD Effective Transfer Rate on Mac (MB/s, Protocol Reference)',
        unit: 'MB/s',
        max: 3500,
        note: 'Macs drop USB 3.2 Gen 2x2 (20 Gbps) drives back to 10 Gbps (~920 MB/s). Use USB4 / TB4 for full speed.',
        rows: [
          { label: 'USB 3.2 Gen 2 (10Gbps)', value: 920, text: '~920 MB/s', color: '#475569' },
          { label: 'Gen 2x2 (Mac fallback)', value: 920, text: '~920 MB/s (trap)', color: '#991b1b' },
          { label: 'USB4 / TB4 (40Gbps)', value: 3100, text: '~3,100 MB/s (3.4x)', color: '#065f46' },
        ],
      },
    ],
  },

  '/articles/quixiai-nvdriver-rust-nvidia-vs-apple-silicon-llm-guide/': {
    lang: 'ja',
    charts: [
      {
        type: 'bar',
        title: '省電力常時稼働の消費電力目安（W）— M4 Mac mini vs ハイエンドGPU',
        unit: 'W',
        max: 640,
        note: 'M4 Mac miniの6W待機 / 26W推論は当ラボ基準想定。RTX 5090は公式TGP 575W（ホストPC別途・当ラボ未実測）。',
        rows: [
          { label: 'M4 Mac mini（待機）', value: 6, text: '約6W（参考）', color: '#065f46' },
          { label: 'M4 Mac mini（推論）', value: 26, text: '約26W（参考）', color: '#0369a1' },
          { label: 'RTX 5090 TGP（公式）', value: 575, text: '575W（GPU単体仕様）', color: '#991b1b' },
        ],
      },
    ],
  },

  '/en/m4-mac-mini-24x7-always-on-power-launchd-guide/': {
    lang: 'en',
    charts: [
      {
        type: 'bar',
        title: '24/7 Monthly Electricity Reference (kWh/mo by Daily Active Hours)',
        unit: 'kWh',
        max: 22,
        note: 'Reference model assuming 6W idle and 26W inference load over 30.4 days/month (~$0.17/kWh US avg).',
        rows: [
          { label: 'Idle only (0h/day)', value: 4.4, text: '4.4 kWh (~$0.75/mo)', color: '#065f46' },
          { label: 'Bot / light (4h/day)', value: 6.8, text: '6.8 kWh (~$1.16/mo)', color: '#0369a1' },
          { label: 'Active dev (8h/day)', value: 9.2, text: '9.2 kWh (~$1.57/mo)', color: '#0369a1' },
          { label: 'Heavy 24/7 (24h/day)', value: 19.0, text: '19.0 kWh (~$3.23/mo)', color: '#0f172a' },
        ],
      },
    ],
  },

  '/en/m4-mac-mini-external-nvme-ssd-llm-storage-guide/': {
    lang: 'en',
    charts: [
      {
        type: 'bar',
        title: '40 GB Model Library Transfer Time by Link Interface (Lower Is Faster)',
        unit: 'sec',
        max: 52,
        note: 'Protocol-reference transfer estimate for 40 GB of GGUF weights. Storage does not speed up token generation itself.',
        rows: [
          { label: 'USB4 / TB4 (~3,100 MB/s)', value: 13.2, text: '~13 sec', color: '#065f46' },
          { label: 'Gen 2x2 Fallback (~920 MB/s)', value: 44.5, text: '~45 sec (10Gbps cap)', color: '#991b1b' },
          { label: 'USB 3.2 Gen 2 (~920 MB/s)', value: 44.5, text: '~45 sec', color: '#475569' },
        ],
      },
    ],
  },
};
