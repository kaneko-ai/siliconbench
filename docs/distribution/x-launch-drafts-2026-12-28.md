# SiliconBench 12/28 00:00 日英 X 再開ローンチパック（厳選 10 本）

> 対象日: 2026-12-28（JST） / 構成: 日本語 6 本（実測差額・結論先行）＋英語 4 本（再現条件とトレードオフ・直訳なし）
> 検疫ルール: `npm run lint:x` で `violations=0` 必須（公式ウェイト URL=23・全角=2・半角=1、JA `<= 260/280`・EN `<= 245/280`、冒頭10字重複禁止、誇張語禁止、`#PR`/`#ad` 先頭固定、全フックに実測数値＋条件1語＋出典/計測日、自社正規ドメイン＋UTM のみ、外部ASP・短縮URL・他ブランド語句 0 件、言語別 3-gram Jaccard `maxJ3 <= 0.15`）

## 12/28 スマホ 1 タップ投下用 最優先 TOP3

### [JA-01] 2026-12-28 00:00 JST（lang: ja / X重み: 188/280 / 余白: 92）
- schedule_jst: 2026-12-28 00:00
- lang: ja
- x_weight: 188/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja01
- source_ref: public/data/siliconbench-measured-v1.json, src/pages/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide.astro

```text
#PR 16GBと24GBの差額3万円を払う前に：M4 16GBのMetal上限は実測12.42GiB。7.37GiBの27B Q2_0は16.21tok/sで収まり、約16.5GiBの27B Q4_K_Mは32GB以上が境界 [実測2026-11-28] https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-vs-24gb-local-llm-buying-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja01
```

### [EN-01] 2026-12-28 00:20 JST（lang: en / X重み: 214/280 / 余白: 66）
- schedule_jst: 2026-12-28 00:20
- lang: en
- x_weight: 214/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/en/data/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en01
- source_ref: public/data/siliconbench-measured-v1.json

```text
#ad +57.4% decode gain (10.3->16.21 tok/s) on 27B Q2_0 with M4 16GB uses --cache-ram 0 --spec-type draft-mtp -c 12288: dirty heap drops 2374->236 MB; 4K TTFT is 82.271s [Measured 2026-11-28] https://siliconbench.kanekiti1125.workers.dev/en/data/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en01
```

### [JA-02] 2026-12-28 07:30 JST（lang: ja / X重み: 197/280 / 余白: 83）
- schedule_jst: 2026-12-28 07:30
- lang: ja
- x_weight: 197/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja02
- source_ref: public/data/siliconbench-measured-v1.json, src/pages/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide.astro

```text
#PR Dirtyヒープ2,374→236MB（-90.06%）：llama-server既定から--cache-ram 0とdraft-mtpを適用した結果、Swap増減も+2,621.2→-122.8MBへ逆転し10.3→16.21tok/s改善 [計測2026-11-28] https://siliconbench.kanekiti1125.workers.dev/articles/apple-silicon-metal-oom-swap-thrashing-fix-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja02
```

## 12/28 ローンチスケジュール残 7 本（#4〜#10：日本語 4 本＋英語 3 本）

### [JA-03] 2026-12-28 12:00 JST（lang: ja / X重み: 184/280 / 余白: 96）
- schedule_jst: 2026-12-28 12:00
- lang: ja
- x_weight: 184/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja03
- source_ref: public/data/siliconbench-measured-v1.json, src/pages/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark.astro

```text
#PR 4時間150周の連続負荷でもpmset熱警告0件・エラー0件：1K平均17.67・4K平均16.14・8K平均15.11tok/sを維持し、筐体発熱より先に統合メモリ容量が律速 [耐久2026-11-28] https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-16gb-4hour-endurance-thermal-throttling-benchmark/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja03
```

### [EN-02] 2026-12-28 13:00 JST（lang: en / X重み: 196/280 / 余白: 84）
- schedule_jst: 2026-12-28 13:00
- lang: en
- x_weight: 196/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/en/tools/apple-silicon-llm-speed-kv-calculator/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en02
- source_ref: src/data/m4-16gb-swap-cliff-v1.json, src/pages/en/tools/apple-silicon-llm-speed-kv-calculator.astro

```text
#ad 5,035 MB swap aborts vs 0 OOMs: qwen2.5-3b Q4_0 holds 65,536 context across 102 rounds, while untuned 27B Q2_0 stalls at 4,096 tokens above 12.42 GiB [Sweep 2026-12-22] https://siliconbench.kanekiti1125.workers.dev/en/tools/apple-silicon-llm-speed-kv-calculator/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en02
```

### [JA-04] 2026-12-28 15:30 JST（lang: ja / X重み: 191/280 / 余白: 89）
- schedule_jst: 2026-12-28 15:30
- lang: ja
- x_weight: 191/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/rtk-rust-token-killer-m4-benchmark-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja04
- source_ref: src/pages/articles/rtk-rust-token-killer-m4-benchmark-guide.astro

```text
#PR pytest出力726→92B（-87.3%圧縮）：CLI圧縮rtk 1.2.1ではgit logも-39.3%削れた一方、git statusは-6.5%、buildは-1.7%止まりのため個別コマンド運用が無難 [検証2026-12-02] https://siliconbench.kanekiti1125.workers.dev/articles/rtk-rust-token-killer-m4-benchmark-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja04
```

### [JA-05] 2026-12-28 18:30 JST（lang: ja / X重み: 192/280 / 余白: 88）
- schedule_jst: 2026-12-28 18:30
- lang: ja
- x_weight: 192/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja05
- source_ref: src/data/evidence.json, src/pages/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide.astro

```text
#PR 20Gbps外付けSSDがMac接続で10Gbpsへ半減：Apple SiliconはUSB 3.2 Gen 2x2非対応のため、内蔵256GBを守り大型GGUFを退避する筐体はUSB4（40Gbps）が定石 [仕様確認2026-12-13] https://siliconbench.kanekiti1125.workers.dev/articles/m4-mac-mini-external-nvme-ssd-llm-storage-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja05
```

### [EN-03] 2026-12-28 20:00 JST（lang: en / X重み: 204/280 / 余白: 76）
- schedule_jst: 2026-12-28 20:00
- lang: en
- x_weight: 204/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en03
- source_ref: src/data/evidence.json, src/pages/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator.astro

```text
#ad ~5.3s TB4 (40Gbps) vs 53s+ SMB NAS cold loads, with 0% steady tok/s loss once GGUF sits in RAM; avoid USB 3.2 Gen 2x2 enclosures dropping to 10Gbps on Mac [Verified 2026-12-13] https://siliconbench.kanekiti1125.workers.dev/en/tools/mac-mini-llm-ssd-usb4-transfer-calculator/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en03
```

### [JA-06] 2026-12-28 21:30 JST（lang: ja / X重み: 198/280 / 余白: 82）
- schedule_jst: 2026-12-28 21:30
- lang: ja
- x_weight: 198/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/articles/japan-vps-5-providers-comparison-bot-llm/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja06
- source_ref: src/lib/vpsTco.js, src/pages/articles/japan-vps-5-providers-comparison-bot-llm.astro

```text
#PR 月8,800円〜の16GB帯VPSは約1年で本体額と交差：公開Webhookは国内2GB VPS（月770〜2,033円・1ヶ月契約）、重い推論は待機6W自宅Mac（31円/kWh）の二層が経済的 [料金確認2026-12-22] https://siliconbench.kanekiti1125.workers.dev/articles/japan-vps-5-providers-comparison-bot-llm/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=ja06
```

### [EN-04] 2026-12-28 23:00 JST（lang: en / X重み: 205/280 / 余白: 75）
- schedule_jst: 2026-12-28 23:00
- lang: en
- x_weight: 205/280
- landing_url: https://siliconbench.kanekiti1125.workers.dev/en/m4-mac-mini-24x7-always-on-power-launchd-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en04
- source_ref: src/lib/vpsTco.js, src/pages/en/m4-mac-mini-24x7-always-on-power-launchd-guide.astro

```text
#ad 6W idle vs 26W load ($0.17/kWh) on 24/7 launchd nodes, yet FileVault pre-boot prompts block unattended reboots; add a 550VA sine-wave UPS or 2GB webhook VPS [Pricing 2026-12-22] https://siliconbench.kanekiti1125.workers.dev/en/m4-mac-mini-24x7-always-on-power-launchd-guide/?utm_source=x&utm_medium=social&utm_campaign=launch_20261228&utm_content=en04
```
