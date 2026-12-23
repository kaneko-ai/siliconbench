# M4 Mac mini (16GB) 64K Long-Context & Swap-Cliff Sweep (`siliconbench-m4-16gb-swap-cliff-v1`)

> **JA要点**: M4 Mac mini（16GB・実測Metal上限12.42 GiB）長文脈・KV量子化スイープ実測（2026-12-22）: bonsai-2.5-27b (Q2_0, KV=FP16): stable up to none, swap cliff onset=4096 tok / bonsai-2.5-27b (Q2_0, KV=Q4_0): stable up to none, swap cliff onset=4096 tok / bonsai-2.5-27b (Q2_0, KV=Q5_0): stable up to none, swap cliff onset=4096 tok / bonsai-2.5-27b (Q2_0, KV=Q8_0): stable up to none, swap cliff onset=4096 tok / qwen2.5-3b (Q4_0, KV=FP16): stable up to 65536 tok, swap cliff onset=not reached / qwen2.5-3b (Q4_0, KV=Q4_0): stable up to 65536 tok, swap cliff onset=not reached / qwen2.5-3b (Q4_0, KV=Q5_0): stable up to 65536 tok, swap cliff onset=not reached / qwen2.5-3b (Q4_0, KV=Q8_0): stable up to 65536 tok, swap cliff onset=not reached。
>
> **EN Summary**: Measured M4 Mac mini (16GB, Metal ceiling 12.42 GiB) long-context KV sweep (2026-12-22): bonsai-2.5-27b (Q2_0, KV=FP16): stable up to none, swap cliff onset=4096 tok; bonsai-2.5-27b (Q2_0, KV=Q4_0): stable up to none, swap cliff onset=4096 tok; bonsai-2.5-27b (Q2_0, KV=Q5_0): stable up to none, swap cliff onset=4096 tok; bonsai-2.5-27b (Q2_0, KV=Q8_0): stable up to none, swap cliff onset=4096 tok; qwen2.5-3b (Q4_0, KV=FP16): stable up to 65536 tok, swap cliff onset=not reached; qwen2.5-3b (Q4_0, KV=Q4_0): stable up to 65536 tok, swap cliff onset=not reached; qwen2.5-3b (Q4_0, KV=Q5_0): stable up to 65536 tok, swap cliff onset=not reached; qwen2.5-3b (Q4_0, KV=Q8_0): stable up to 65536 tok, swap cliff onset=not reached.

- **Data Class**: `empirical_measured` (`contains_estimates: false`)
- **Hardware**: Apple M4 Mac mini (16GB Unified Memory) (Metal ceiling `12.42 GiB`)
- **License**: https://creativecommons.org/licenses/by/4.0/
- **Record Count**: 40

| Model / Weight Quant | KV Cache | Context | Decode (tok/s) | Vs Min Ctx | Peak Footprint | Swap Used | pmset Thermal | Regime |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `bonsai-2.5-27b Q2_0` | `FP16` | 4096 | 0.00 | +0.0% | 4.47 GB | 5035.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `FP16` | 8192 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `FP16` | 16384 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `FP16` | 32768 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `FP16` | 65536 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q4_0` | 4096 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q4_0` | 8192 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q4_0` | 16384 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q4_0` | 32768 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q4_0` | 65536 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q5_0` | 4096 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q5_0` | 8192 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q5_0` | 16384 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q5_0` | 32768 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q5_0` | 65536 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q8_0` | 4096 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q8_0` | 8192 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q8_0` | 16384 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q8_0` | 32768 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `bonsai-2.5-27b Q2_0` | `Q8_0` | 65536 | 0.00 | +0.0% | N/A | 4955.0 MB | 0 (nominal) | `oom_abort` |
| `qwen2.5-3b Q4_0` | `FP16` | 4096 | 43.72 | +0.0% | 2.16 GB | 5003.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `FP16` | 8192 | 41.27 | -5.6% | 2.31 GB | 5003.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `FP16` | 16384 | 36.00 | -17.7% | 2.61 GB | 5003.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `FP16` | 32768 | 28.54 | -34.7% | 3.21 GB | 5003.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `FP16` | 65536 | 20.18 | -53.8% | 4.40 GB | 5003.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q4_0` | 4096 | 42.53 | +0.0% | 2.07 GB | 5027.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q4_0` | 8192 | 38.74 | -8.9% | 2.11 GB | 5027.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q4_0` | 16384 | 33.28 | -21.8% | 2.21 GB | 5027.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q4_0` | 32768 | 25.26 | -40.6% | 2.40 GB | 5027.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q4_0` | 65536 | 17.86 | -58.0% | 2.79 GB | 5027.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q5_0` | 4096 | 36.28 | +0.0% | 2.08 GB | 5019.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q5_0` | 8192 | 29.75 | -18.0% | 2.13 GB | 5019.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q5_0` | 16384 | 22.47 | -38.1% | 2.25 GB | 5019.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q5_0` | 32768 | 14.66 | -59.6% | 2.47 GB | 5019.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q5_0` | 65536 | 8.68 | -76.1% | 2.93 GB | 5019.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q8_0` | 4096 | 43.11 | +0.0% | 2.10 GB | 5011.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q8_0` | 8192 | 39.58 | -8.2% | 2.18 GB | 5011.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q8_0` | 16384 | 34.20 | -20.7% | 2.35 GB | 5011.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q8_0` | 32768 | 26.42 | -38.7% | 2.68 GB | 5011.0 MB | 0 (nominal) | `in_ram_stable` |
| `qwen2.5-3b Q4_0` | `Q8_0` | 65536 | 18.21 | -57.8% | 3.35 GB | 5011.0 MB | 0 (nominal) | `in_ram_stable` |
