# SiliconBench 12/28 00:00 日英 X 再開ローンチパック（厳選 10 本）

> 対象日: 2026-12-28（JST） / 構成: 日本語 6 本（実機検証の結論）＋英語 4 本（再現条件とトレードオフ・直訳なし）
> 検疫ルール: `npm run lint:x` で `violations=0` 必須（自社正規ドメイン＋UTM のみ、外部ASP・短縮URL・他ブランド語句 0 件、`#PR`/`#ad` 視認位置固定、JA `<= 140` / EN `<= 260`・URL 23字換算、言語別 3-gram Jaccard `maxJ3 <= 0.15`）

## 12/28 スマホ 1 タップ投下用 最優先 TOP3

### [JA-01] 2026-12-28 00:00 JST（lang: ja / X換算: 138/140字）
- schedule_jst: 2026-12-28 00:00
- lang: ja
- x_chars: 138/140
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja01
- source_ref: public/data/siliconbench-measured-v1.json, src/pages/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide.astro

```text
#PR M4 Mac mini 16GBのMetal上限は実測12.42 GiB（-22.38%）。7.37 GiBの27B Q2_0は16.21 tok/sで収まり、約16.5 GiBの27B Q4_K_Mは32GB以上が境界 https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja01
```

### [EN-01] 2026-12-28 00:20 JST（lang: en / X換算: 251/260字）
- schedule_jst: 2026-12-28 00:20
- lang: en
- x_chars: 251/260
- landing_url: https://siliconbench.kanekiti1125.workers.dev/en/data/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en01
- source_ref: public/data/siliconbench-measured-v1.json

```text
#ad Reproducing 16.21 tok/s on 27B Q2_0 (7.37 GiB) on M4 16GB requires --cache-ram 0 --spec-type draft-mtp -c 12288 (temp=0.0, seed=42). Trade-off: dirty heap drops 90.06% (2374->236 MB), while 4K uncached TTFT averages 82.271s https://siliconbench.kanekiti1125.workers.dev/en/data/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en01
```

### [JA-02] 2026-12-28 07:30 JST（lang: ja / X換算: 139/140字）
- schedule_jst: 2026-12-28 07:30
- lang: ja
- x_chars: 139/140
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja02
- source_ref: public/data/siliconbench-measured-v1.json, src/pages/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide.astro

```text
#PR llama-server標準で2,374 MBのDirtyヒープは--cache-ram 0とdraft-mtpで236 MB（-90.06%）へ縮小。Swapも-122.8 MBに転じ10.3→16.21 tok/s改善 https://siliconbench.kanekiti1125.workers.dev/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja02
```

## 12/28 ローンチスケジュール残 7 本（#4〜#10：日本語 4 本＋英語 3 本）

### [JA-03] 2026-12-28 12:00 JST（lang: ja / X換算: 129/140字）
- schedule_jst: 2026-12-28 12:00
- lang: ja
- x_chars: 129/140
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja03
- source_ref: public/data/siliconbench-measured-v1.json, src/pages/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark.astro

```text
#PR 4時間・150ラウンド連続負荷でもM4 16GBのpmset熱警告は0件、エラー0件。1K平均17.67・4K平均16.14・8K平均15.11 tok/sを維持し、筐体熱より先にメモリ上限が律速します https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja03
```

### [EN-02] 2026-12-28 13:00 JST（lang: en / X換算: 251/260字）
- schedule_jst: 2026-12-28 13:00
- lang: en
- x_chars: 251/260
- landing_url: https://siliconbench.kanekiti1125.workers.dev/en/tools/apple-silicon-llm-speed-kv-calculator/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en02
- source_ref: src/data/m4-16gb-swap-cliff-v1.json, src/pages/en/tools/apple-silicon-llm-speed-kv-calculator.astro

```text
#ad Across our 40-record swap-cliff sweep, qwen2.5-3b Q4_0 holds 65,536 context with 0 OOMs over 102 rounds, while unoptimized 27B Q2_0 hits 5,035 MB swap aborts at 4,096 tokens. Cap context or use q4_0 KV cache below 12.42 GiB https://siliconbench.kanekiti1125.workers.dev/en/tools/apple-silicon-llm-speed-kv-calculator/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en02
```

### [JA-04] 2026-12-28 15:30 JST（lang: ja / X換算: 134/140字）
- schedule_jst: 2026-12-28 15:30
- lang: ja
- x_chars: 134/140
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/rtk-rust-token-killer-m4-benchmark-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja04
- source_ref: src/pages/articles/rtk-rust-token-killer-m4-benchmark-guide.astro

```text
#PR CLI圧縮rtk 1.2.1実測：pytestは726B→92B（-87.3%）、git logは-39.3%削減できた一方、git statusは-6.5%、ビルドは-1.7%止まり。個別コマンド指定が安全です https://siliconbench.kanekiti1125.workers.dev/articles/rtk-rust-token-killer-m4-benchmark-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja04
```

### [JA-05] 2026-12-28 18:30 JST（lang: ja / X換算: 137/140字）
- schedule_jst: 2026-12-28 18:30
- lang: ja
- x_chars: 137/140
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja05
- source_ref: src/data/evidence.json, src/pages/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide.astro

```text
#PR Apple SiliconのUSB端子はUSB 3.2 Gen 2x2（20Gbps）非対応で10Gbpsへ落ちます。内蔵256GBの余白を守り大型GGUFを入れ替える外付けNVMeはUSB4（40Gbps）が鉄則です https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja05
```

### [EN-03] 2026-12-28 20:00 JST（lang: en / X換算: 248/260字）
- schedule_jst: 2026-12-28 20:00
- lang: en
- x_chars: 248/260
- landing_url: https://siliconbench.kanekiti1125.workers.dev/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en03
- source_ref: src/data/evidence.json, src/pages/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator.astro

```text
#ad External NVMe storage adds 0% steady-state tok/s loss once GGUF weights sit in RAM, yet cold loads split sharply: ~5.3s via Thunderbolt 4 (40Gbps) vs 53s+ over SMB NAS, while Gen 2x2 cases negotiate down to 10Gbps on Mac https://siliconbench.kanekiti1125.workers.dev/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en03
```

### [JA-06] 2026-12-28 21:30 JST（lang: ja / X換算: 136/140字）
- schedule_jst: 2026-12-28 21:30
- lang: ja
- x_chars: 136/140
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/japan-vps-5-providers-comparison-bot-llm/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja06
- source_ref: src/lib/vpsTco.js, src/pages/articles/japan-vps-5-providers-comparison-bot-llm.astro

```text
#PR 外部Webhook常駐は国内VPS 2GB帯（月額上限770〜2,033円参考）、重い推論は自宅Mac（待機6W・31円/kWh試算）へ分ける二層運用が堅実。16GB帯VPS（月8,800円〜）は約1年で本体額と交差 https://siliconbench.kanekiti1125.workers.dev/articles/japan-vps-5-providers-comparison-bot-llm/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja06
```

### [EN-04] 2026-12-28 23:00 JST（lang: en / X換算: 250/260字）
- schedule_jst: 2026-12-28 23:00
- lang: en
- x_chars: 250/260
- landing_url: https://siliconbench.kanekiti1125.workers.dev/en/m4-mac-mini-24x7-always-on-power-launchd-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en04
- source_ref: src/lib/vpsTco.js, src/pages/en/m4-mac-mini-24x7-always-on-power-launchd-guide.astro

```text
#ad Headless 24/7 launchd nodes draw 6W idle and 26W under inference ($0.17/kWh), yet FileVault pre-boot prompts block unattended restarts after power drops. Pair a 550VA pure sine-wave UPS or keep public webhooks on a 2GB VPS https://siliconbench.kanekiti1125.workers.dev/en/m4-mac-mini-24x7-always-on-power-launchd-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en04
```
