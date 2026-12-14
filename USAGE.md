# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that only show credits.



| Date       | Tool       | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
|------------|------------|-------------:|--------------:|------------------------|----------------:|
| 2026-12-14 | Copilot    | ---          | ---           | 2.839578 AIU           |                 |
| 2026-12-13 | Copilot    | ---          | ---           | 58.9685265 AIU         |                 |
| 2026-12-12 | Copilot    | ---          | ---           | 21.1079365 AIU         |                 |
| 2026-12-12 | Copilot    | ---          | ---           | 1.39391 AIU            |                 |
| 2026-12-06 | Gemini CLI | 15,022       | 71,790        | ---                    |                 |
| 2026-11-22 | Gemini CLI | 2,472,851    | 28,506        | ---                    | $1.44372        |
| 2026-11-21 | Gemini CLI | 3,744,234    | 29,395        | ---                    | $2.09463        |
| 2026-11-03 | Gemini CLI | 24,931       | 63            | ---                    | $0.01306        |
| 2026-11-03 | Gemini CLI | 24,985       | 63            | ---                    | $0.01309        |
| 2026-11-03 | Gemini CLI | 66,371       | 2,192         | ---                    | $0.04160        |
| 2026-10-21 | Gemini CLI | 12,424       | 659           | ---                    | $0.01179        |
| 2026-10-21 | Gemini CLI | 27,278       | 104           | ---                    | $0.01386        |



Price list used
- Gemini 3 Flash Preview: input $0.50/M, cached input $0.05/M, output $3.00/M.
- Gemini 3.5 Flash-Lite: input $0.30/M, output $2.50/M.
- Gemini 3.8 Flash: input $0.75/M, output $3.75/M
- Other models: zero token usage, so no cost.
- Copilot session 2026-12-13: 58.9685265 AIU from local session telemetry (58,968,526,500 nano-AIU); no dollar cost was calculated.
- Copilot session 2026-12-14: 2.839578 AIU (2,839,578,000 nano-AIU) from local session telemetry across 22 model requests; no dollar cost was calculated.
- Copilot sessions 2026-12-12: 21.1079365 AIU (21,107,936,500 nano-AIU) and 1.39391 AIU (1,393,910,000 nano-AIU), from local session telemetry; no dollar cost was calculated.
- Gemini CLI session 2026-12-14: 195 requests total, 15,022 input tokens, 380,922 cache reads, and 71,790 output tokens. Cost was not calculated because the exact model versions and applicable cache-read prices were not provided.
