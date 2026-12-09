# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 需求（Requirements）

**产品目标**：100% 零成本的旅行行程规划器，部署在 GitHub Pages。

**核心输入**：出发地、目的地、预算（可选币种）、天数、交通方式、景点偏好。

**核心输出**：包含重点景点、路线地图、每日行程、装备清单的详细行程手册。每次生成都必须包含 4
个核心模块——交通路线（`transportPlan`）、预算明细（`budgetBreakdown`）、必吃美食
（`mustEatFood`）、避坑提示（`pitfallWarnings`），缺一不可，由 prompt 要求 + 响应二次校验双重
保证（见下方 Architecture 的 "Generation data flow"）。

**用户背景与约束**：
- 面向全球任意目的地规划，不是仅限中国大陆场景的工具；用户本人常驻日本，因此不能默认往中国大
  陆专用服务（高德/百度地图、仅限中国的 AI 服务商等）去想，地图/AI 服务商/币种等地域相关默认值
  要能覆盖全球使用场景。
- 完全静态托管、零后端、零数据库，一切状态留在用户浏览器本地。
- AI 能力由用户自带 API Key（BYO Key）实现，Key 只存本地浏览器，不经过任何服务器中转。
- 界面与生成内容需支持中/日/英三语切换。
- 生成结果需可网页内浏览，并支持一键导出 PDF。
- 历史生成过的行程保存在浏览器本地，可查看/删除/清空。

**工程规范**（用户明确要求，详见下方 Mandatory rules 与 Testing conventions）：命名必须用清晰
英文、修改代码必须同步更新对应测试、严禁引入 Tech stack 之外的第三方依赖、测试必须验证真实行
为且遵循先红后绿的工作流。

## Tech stack

React 19 + TypeScript, built and bundled by Vite. State/persistence via Zustand
(`zustand/middleware persist`, backed by `localStorage`). i18n via `react-i18next`. Map via
Leaflet/`react-leaflet` with OpenStreetMap tiles. PDF export via `jspdf` + `html2canvas`.
Linting via `oxlint`. Tests via `vitest` + `jsdom`. CI/CD via GitHub Actions, hosted on GitHub
Pages. No backend, no database, no server-side code anywhere in this repo.

## Mandatory rules

- **Naming**: variable and function names must be clear, meaningful English — no pinyin,
  transliterations, or cryptic abbreviations. (Conventional short names like `i` in a loop or
  `err` in a catch are fine.)
- **Keep tests in sync**: whenever a source file is modified, update its corresponding test
  file (see Testing conventions below) in the same change. A behavior change with no
  corresponding test update is incomplete work, not a follow-up.
- **Authorship header**: every source file (`.ts`/`.tsx`/`.css`, scripts) starts with the
  two-line `SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0` / `Copyright (c) 2026
  qimeimeiqi` header — add it to new files too. Author/license constants live only in
  `src/lib/authorship.ts` (used by the app footer and the build banner).
- **Do not introduce third-party dependencies outside the stack above** without the user's
  explicit approval first. If a task seems to need a library beyond what's listed in Tech
  stack, ask before adding it rather than pulling one in on your own judgment.

## Commands

```bash
npm run dev          # start Vite dev server
npm run build         # tsc -b && vite build (type-check, then build to dist/)
npm run build:offline     # offline/file:// variant to dist-offline/ (see "Offline package" below)
npm run package:release    # build:offline + print manuals to PDF + zip -> release/Wanderly-v<version>.zip (Windows, needs Edge or Chrome)
npm run preview        # preview the production build locally
npm run lint          # oxlint
npm test            # vitest run (single pass, CI-friendly)
npm run test:watch      # vitest (watch mode)
```

Run a single test file: `npx vitest run src/lib/prompt.test.ts`
Run tests matching a name: `npx vitest run -t "some test name substring"`

## Architecture

This is a **100% static, zero-backend** trip itinerary planner deployed to GitHub Pages
(`vite.config.ts` sets `base` to `/tripplanner/` to match the repo name when building for
GitHub Pages — update the fallback if the repo is ever renamed or forked — but `/` when
`process.env.VERCEL` is set, since Vercel serves the site at the domain root instead of under a
project-site subpath; see Deployment below). There is no server and no database; all state
lives in the browser (`localStorage` via zustand's `persist` middleware).

### AI is bring-your-own-key, called directly from the browser

The user supplies their own AI provider API key in Settings; it is stored only in
`localStorage` (`useSettingsStore`, key `tripplanner-settings`) and sent directly from the
browser to the provider's API. There is no proxy — never add a backend/serverless function to
relay these calls, that would break the "100% free, static hosting" constraint this project is
built around.

Two request "flavors" are supported (`ApiFlavor` in `src/store/settingsStore.ts`):
- `openai-compatible`: `POST {baseUrl}/chat/completions`, `Authorization: Bearer <key>` — used
  by OpenAI, OpenRouter, DeepSeek, and Gemini's OpenAI-compatibility endpoint.
- `anthropic`: `POST {baseUrl}/messages`, `x-api-key` + `anthropic-version` header, plus the
  `anthropic-dangerous-direct-browser-access: true` header required for direct browser calls.

`PROVIDER_PRESETS` in `settingsStore.ts` maps a provider id to `{ baseUrl, flavor,
defaultModel }`. Adding support for a new OpenAI-compatible or Anthropic-compatible provider is
usually just adding a preset entry — it does not need new request-building code. A genuinely
different wire format would need a third flavor and a new branch in `src/lib/aiClient.ts`.

`aiClient.ts`'s `callAi()` retries transient failures (HTTP 408/429/500/502/503/504/529 — e.g.
Gemini's frequent free-tier 503 "model overloaded") up to 5 attempts with exponential backoff
(3s, 6s, 12s, 24s — ~45s of waiting in total, long enough to ride out a typical overload spike), reporting progress through an `onRetry(attempt, maxAttempts, delayMs)` callback that
`App.tsx` surfaces in the UI. Non-transient errors (401, 404, etc.) are not retried.

### Generation data flow

`TripForm` → `TripInput` → `buildPrompt()` (`src/lib/prompt.ts`) builds a system/user prompt
pair that instructs the model to return one JSON object matching a fixed schema (destination,
summary, highlights, route, dailyPlans, equipment, tips, plus the 4 core sections below) →
`callAi()` → raw text → `parseItineraryResponse()` extracts JSON defensively (handles ```json
fences, unlabeled fences, or JSON embedded in surrounding prose), validates shape, and enforces
the core sections, throwing `AI_RESPONSE_NOT_JSON`, `AI_RESPONSE_SHAPE_INVALID`, or
`AI_RESPONSE_MISSING_CORE_SECTIONS:<key1>,<key2>,...` on failure → resulting `Itinerary` is
rendered by `ItineraryView` and appended to `useTripStore`'s history (capped at 50 entries,
newest first, persisted under `tripplanner-history`).

**Every generated itinerary must include 4 core sections**, each a required non-empty array on
`Itinerary` (`CORE_SECTION_KEYS` in `src/lib/prompt.ts` is the single source of truth for
which): `transportPlan` (交通路线), `budgetBreakdown` (预算明细), `mustEatFood` (必吃美食), and
`pitfallWarnings` (避坑提示). This is enforced twice — the prompt explicitly instructs the model
that a response missing or emptying any of them is invalid, and `parseItineraryResponse`
independently re-validates the actual response and rejects it (surfaced to the user as a
translated error listing exactly which sections were missing) rather than silently defaulting
to `[]` the way the other, non-core optional fields do. `ItineraryView` reads these 4 fields
with a `?? []` fallback since trip records saved to `localStorage` history before this
validation existed won't have them.

### i18n

Three languages (zh/ja/en) via `react-i18next`, resources in `src/i18n/locales/*.json`. The
active language is *not* a separate i18n concern — it's a field on `useSettingsStore`
(`language`), and `App.tsx` syncs it into `i18next` via `useEffect`. When adding user-facing
strings, add the key to all three locale files, not just one.

### Map and PDF export are code-split

`MapView` (Leaflet + OpenStreetMap, no API key needed) is loaded via `React.lazy` inside
`ItineraryView`, and `pdfExport.ts` dynamically `import()`s `html2canvas`/`jspdf` only when the
user actually clicks export. Keep new heavy dependencies (map libraries, PDF/image processing,
etc.) behind a dynamic import the same way rather than adding them to the main bundle.

PDF export renders one block at a time rather than one flattened full-page screenshot:
`pdfLayout.ts`'s `collectPdfBlocks()` walks `ItineraryView`'s export container and returns each
top-level `<h2>`/`<p>`/`<section>` as an atomic, non-splittable block — except the daily-plan
section, which it splits into its heading plus one block per `.day-card`, so a multi-day trip can
still break cleanly between days. `planPdfLayout()` (pure, unit-tested) then decides which page
and Y offset each block lands at, moving a block to a fresh page rather than letting
`pdf.addImage` cut it across a page boundary — a block taller than a full page (rare) is still
sliced across pages as a fallback rather than dropping content, and a section heading won't be
left orphaned alone at the bottom of a page. `pdfExport.ts` is the thin orchestration layer that
calls `html2canvas` per block and draws them via `jsPDF` using that plan. Any element marked
`data-pdf-exclude="true"` (used on the map `<section>`) is skipped from the export entirely — a
live Leaflet map doesn't render meaningfully as a static `html2canvas` snapshot (missing tiles,
misplaced route overlay, and none of it is interactive on paper anyway), so it's better left out
than included broken.

### Offline package (Gumroad download)

The app is also distributed as a free download on Gumroad: a zip whose `Wanderly.html` is
double-clicked and runs straight from disk (`file://`), with no local server. `vite build --mode
offline` (`vite.config.ts`) makes that possible: `base: './'`, one classic IIFE bundle
(`codeSplitting: false`, so the lazy map / PDF imports are inlined — browsers refuse to load
`<script type="module">` from `file://`), and a tiny inline plugin that rewrites the script tag
to `<script defer>`. Everything else (BYO key calls, OSM tiles, localStorage) was verified to
work from `file://` in Edge. `scripts/package-release.ps1` renames `index.html` to
`Wanderly.html`, adds `docs/release/README.txt`, prints `docs/manual/{en,zh,ja}.html` to PDF
with headless Edge/Chrome, and zips the result into `release/` (gitignored, as is
`dist-offline/`). The version in the zip name comes from `package.json`.

User manuals live in `docs/manual/` (one HTML per language + shared `manual.css`, screenshots
in `docs/manual/images/`). When a user-facing label changes, update the manuals' quoted UI
text in all three languages too.

### Deployment

`.github/workflows/deploy.yml` builds and deploys `dist/` to GitHub Pages on every push to
`main` (via `actions/upload-pages-artifact` + `actions/deploy-pages`). GitHub Pages must have
its Source set to "GitHub Actions" in repo settings (already configured for this repo via `gh
api repos/.../pages -f build_type=workflow`).

The repo is also connected to Vercel, which builds and deploys independently on push (its own
integration, not a step in `deploy.yml`). Vercel serves the site at its domain's root rather
than under a `/tripplanner/` subpath, so `vite.config.ts` switches `base` to `/` whenever
`process.env.VERCEL` is set — Vercel injects that variable into every build automatically, so
no project-level configuration is needed for this to work. If asset requests 404 on a Vercel
deployment, that base-path switch is the first thing to check.

### Testing conventions

Vitest + jsdom, test files colocated as `*.test.ts` next to the source they cover (see
`src/lib/*.test.ts`, `src/store/*.test.ts`). Zustand stores are singletons — tests reset state
in `beforeEach` via `useXStore.setState(initialState, true)` and clear `localStorage`. Mock
`fetch` with `vi.stubGlobal('fetch', vi.fn())` and use `vi.useFakeTimers()` /
`vi.advanceTimersByTimeAsync()` to test the retry backoff without real delays.

**These rules are mandatory for every test written in this repo, not just suggestions:**
- Every test must assert a concrete input against a concrete expected output. Never write a
  vacuous assertion like `expect(true).toBe(true)`.
- Never hardcode an expected value just to force a test to pass, and never add test-only
  branches to production code (e.g. `if (testMode) { ... }`) to make a test pass artificially.
- Write the test first and confirm it actually fails (red) before making it pass (green) —
  don't write the implementation first and then a test that trivially confirms it. For a test
  added against existing code, verify it isn't vacuous by temporarily breaking the
  implementation and confirming the test fails, then revert (see this repo's git history for
  examples of this mutation-check workflow).
- Cover boundary values, exception paths, and error conditions — not just the happy path.
- Name each test so its purpose is obvious without reading the test body.
- If the expected behavior for a case is ambiguous, ask the user rather than guessing and
  proceeding on an assumption.

## 设计决策（Design decisions）

关键设计取舍和选择的理由，便于理解"为什么不是另一种做法"，改动这些决策前先确认是否仍然成立：

- **纯静态 + BYO Key，而非自建后端代理**：满足"100% 零成本"的硬约束——一旦引入后端/代理，就需
  要付费的服务器或函数调用额度。代价是 API Key 会经浏览器直接发往第三方服务商，这个风险已经在
  设置页面的文案里向用户明确告知，属于已知且接受的取舍。
- **OpenAI 兼容接口为主 + Anthropic 原生适配器，而非为每个服务商单独写适配器**：绝大多数主流服
  务商（OpenAI、OpenRouter、DeepSeek、Gemini）都提供 OpenAI 兼容层，一套代码可以适配所有，只有
  Anthropic 原生接口格式不同，才需要第二套（见 `ApiFlavor`）。
- **Leaflet + OpenStreetMap，而非高德/百度/Google Maps**：免费、无需 API Key、无使用量限制，且
  能覆盖全球任意目的地——用户常驻日本、规划的是全球行程，不能锁定中国大陆专用地图服务。
- **Zustand + `localStorage` persist，而非自建后端存储历史**：与"零后端"约束一致；代价是历史记
  录只存在单一浏览器/设备上，换设备会丢失，这是已知取舍（见 README）。
- **4 个核心模块用"prompt 要求 + 响应后二次校验"双重机制，而非只在 prompt 里要求**：AI 有可能
  不严格遵循 prompt 指令而漏掉字段，仅靠 prompt 无法保证。所以 `parseItineraryResponse` 会二次
  校验，缺失时直接拒绝该次生成并报错，而不是静默展示不完整的行程。
- **三语通过 `react-i18next` + 用户手动切换，而非自动检测浏览器语言**：`i18next-browser-
  languagedetector` 曾经装过但从未接线使用，后来被移除——语言完全由用户在设置里手动选择并持久
  化，避免自动检测带来的意外切换。
- **Vitest 而非 Jest**：项目已用 Vite 构建，Vitest 与 Vite 配置无缝集成，不需要额外的 transform
  配置。
- **`parseItineraryResponse` 的兼容性回归测试基于已知 LLM JSON 输出问题模式构造，而非真实抓包样
  本**：项目是纯前端 BYO Key 架构，没有服务端日志，无法获取用户实际使用中遇到的真实解析失败样
  本。因此 `prompt.test.ts` 里"已知 LLM JSON 输出问题模式"这组测试（尾随逗号、单层 wrapper 包
  裹如 `{"itinerary": {...}}`、budgetBreakdown 金额被写成数字字符串）是基于文档化的、有据可查的
  常见 LLM 输出问题构造的，测试命名和注释里明确标注这一点，不冒充真实样本。等实际使用中真的遇
  到解析失败，再用那次的真实响应补充回归测试（对应 Issue #3 的验收标准）。
- **预算合理性校验：阈值 20%，且只在实际总额超出预算时提示**：`budgetCheck.ts` 的
  `BUDGET_OVERAGE_THRESHOLD` 定为 0.2，`isBudgetOverThreshold` 只在
  `(总额 - 预算) / 预算 > 20%` 时返回 true——远低于预算的情况不触发提示。这是产品判断而非技术限
  制：超支是用户最关心、最需要被提醒的场景，远低于预算的提示价值较低且容易造成"提示疲劳"，改动
  这个阈值或触发方向前先确认这个取舍是否仍然成立。
- **预算不足场景复用现有的超支提示横幅，而非新建一套独立机制**：当用户给的预算不现实地偏低时，
  `buildPrompt` 明确要求 AI 不要为了凑预算而扭曲行程质量，照样给出现实、性价比最高的方案，即使
  真实花费超出用户预算——这必然会触发上面那条超支 20% 的提示横幅，等于自动提醒了"预算不够"，不
  需要再单独设计一套"预算不足"专属提示。
- **出发地/目的地新增"国家/地区"字段用单个自由文本框，而非拆成国家+省份两个字段或国家下拉菜
  单**：全球同名地点（如法国 Paris 和美国得州 Paris）需要靠国家/地区消歧，但完整的全球国家列表
  下拉菜单需要维护一份静态数据、拆两个字段会让表单变长，权衡后选择每侧一个可选的自由文本框（例
  如"日本"或"France, not Texas"），跟 AI 消歧的目的一致又不增加表单复杂度或数据维护成本。
- **预算/天数改为可选后，输入框默认值保持不变（预算 200000、天数 5），而非默认留空**：多数用户
  会直接使用默认值，默认留空反而增加了每次都要手动填写的摩擦；真正想要"AI 自动规划"的用户主动清
  空对应输入框即可触发。
- **网站展示名改为"漫旅 Wanderly"，但仓库名/`package.json` 的 `name`/`vite.config.ts` 的
  `base: '/tripplanner/'` 保持不变**：展示名只是 i18n 里的 `app.title`（`index.html` 的
  `<title>` 同步更新）和 README 标题，纯前端文案层面的改动；仓库名和 `base` 路径被 GitHub Pages
  项目页面地址、Vercel 项目关联、`vite.config.ts` 里的部署判断逻辑等多处依赖，贸然改名会破坏这
  些已经跑通的部署配置（参考 Deployment 一节），收益也不成比例。如果以后真的要连仓库名一起改，
  需要同步走一遍仓库改名+GitHub Pages base path+Vercel 项目重新关联的完整流程，而不是只改一两个
  文件。
- **视觉主题改为抹茶绿 (`--accent: #7a9c68`) + 米白/淡黄背景 (`--bg`)，配手绘风格的花草装饰元
  素，而非极简纯色或大幅插画横幅**：产品定位是"帮用户放松地规划旅行"，柔和的自然色系 + 卡片顶部
  波浪形草地装饰条（`index.css` 里新增的 `--flower`/`--flower-soft` 是给装饰元素用的强调色，不
  是功能色）+ 按钮 hover 时的树叶摇摆动画，比纯色极简风格更贴合"放松"这个产品调性，又不需要额外
  加载任何插画图片资源（全部用内联 SVG/CSS `mask-image` 实现，零新增依赖、零新增网络请求）。
- **生成等待期间的"阶段性文案轮播 + 旅行小贴士轮播 + 树叶浮动插画"三件套，而非显示精确的已用时
  计时器**：目的是让用户在长时间等待时感觉"有进展"而不是感觉"卡住了"，阶段文案（如"正在核算预
  算…"）和小贴士都是编好的固定文案，跟真实生成进度无关，纯粹是缓解焦虑的视觉/文案手段；没有采用
  已用时计时器，因为诚实展示"已经等了很久"反而可能加重焦虑，跟这里想要的效果相反。
- **重试横幅用 `--warning`（琥珀色）而非 `--danger`（红色）**：自动重试是正常的、通常能自愈的
  状态，用报错的红色会让用户误以为已经失败；真正耗尽重试次数后的最终失败横幅仍然是 `--danger`。
- **修改已生成行程的方式，先做"AI 对话式微调"（`buildTweakPrompt`），手动逐项编辑 UI（删除/改
  时间/换景点的直接操作）留到以后**：一句自然语言指令能覆盖"删景点""改时间""换景点"等大多数调
  整场景，且能与"预算超支自动精简"复用同一套机制（自动精简本质上就是一条预先写好的指令，见下一
  条），实现成本远低于一整套所见即所得的行程编辑器。`buildTweakPrompt` 把当前完整 `Itinerary`
  JSON 和用户的自然语言指令一起发给 AI，要求"只改这一处，其余尽量保持原样"，复用跟 `buildPrompt`
  完全相同的 4 个核心模块校验（`parseItineraryResponse`）。微调结果通过 `tripStore.
  updateTripItinerary` 原地更新对应历史记录（不新建一条），`renameTrip` 设置的自定义名字不受影
  响。
- **预算超支的"自动精简方案"按钮复用 AI 微调机制，而非另开一套逻辑**：`buildBudgetTrimInstruction`
  只是按当前语言拼一条"总花费必须控制在 X 预算内"的固定指令，再调用和自由文本微调完全相同的
  `handleTweak` 流程——这样只需要维护一套"改动行程并写回历史"的代码路径。
- **景点卡片新增的开放时间/休息日/参考门票/官方备注都是 AI 估算，非实时数据**：因此这些字段在
  prompt 里明确要求"不确定就不要编造"、允许留空，且只要任意一个景点带了这类信息，前端就会在该板
  块顶部显示一次"仅供参考，请以官方信息为准"的免责声明（`itinerary.highlightInfoDisclaimer`），
  而不是逐条重复标注。
- **出行人数是必填项（默认 2），不像预算/天数那样允许留空交给 AI 猜**：预算/天数 AI 有能力给出
  合理默认值，但出行人数几乎总是用户自己确定知道的信息，没有必要提供"AI 自动决定"的选项；无障碍
  需求（老人/小孩/轮椅）则是可选的多选开关，默认不勾选。
- **地图改为围绕 `highlights`（目的地内的景点）自动缩放定位，而非把 `route`（含出发地）整体纳入
  缩放范围**：出发地和目的地跨洲时，把两端都纳入 `fitBounds` 会导致地图缩得很远、目的地本身反而
  看不清；`MapView` 现在只用 `highlights` 计算缩放边界，并且只绘制落在目的地周边（`highlights`
  外扩 50% 范围内）的路线点连线，出发地这类远处的点不会被画进折线里。
- **历史行程支持重命名（`TripRecord.name`），未命名时仍回退显示"出发地 → 目的地"**：重命名用行
  内表单编辑，而不是浏览器原生 `prompt()` 弹窗——原生弹窗会阻塞页面且无法样式化，也无法被自动化
  工具正常测试。
- **`parseItineraryResponse` 会递归修复被 AI 拆成字符索引对象的字符串字段，而不是只处理已知的
  几个字段**：真实生产报过一次 bug——AI 偶尔会把某个本该是纯字符串的字段（简介、避坑提示、预算
  备注等，位置不固定）拆成 `{"0":"a","1":"b",...}` 这样的字符索引对象，这类对象一旦被直接渲染，
  React 会直接报错崩溃，而这个项目当时没有任何 Error Boundary 兜底，会导致整个页面变白且不报任
  何用户可见的提示。`sanitizeMangledStrings` 在 JSON.parse 之后立刻对整棵响应树做一次递归遍历，
  把"键是连续整数 0..n-1 且值全是字符串"的对象统一识别并拼回原字符串——这样无论 AI 把哪个字段拆
  坏，都能在同一处兜住，而不必对着 summary/note/warning 等每一个文本字段分别写归一化逻辑。
- **`ItineraryView` 外面包了一层 `ErrorBoundary`，`key={result.id}` 而不是内部状态复位**：上面
  那个字符串修复只是"已知的一种"畸形响应，无法保证覆盖所有情况，所以这里作为兜底——任何渲染期间
  抛出的未捕获异常都会被这层边界拦住，展示一条本地化的友好提示而不是让整个页面变白。清除已捕获的
  错误状态用的是换 `key` 强制重新挂载整个组件，而不是在 `componentDidUpdate` 里手动 `setState`
  ——后者是 oxlint 明确警告的模式（容易在没约束好时造成二次渲染甚至死循环），换 `key` 是 React
  官方文档推荐的、更简单可靠的复位方式。
- **所有按钮/标签/chip 统一加"按下微缩小 + 阴影变浅"的点击反馈（`--btn-shadow` 令牌 +
  `:active` 规则），而不是只给单个按钮加加载态**：用户反馈"导出 PDF 点了感觉没反应，直到保存
  窗口弹出来才知道点成功了"——这本质上是"点击那一刻缺乏即时反馈"的通用问题，不是导出 PDF 一个按
  钮的问题，所以在全局层面统一解决，而不是每个按钮各写一套。
- **导出 PDF 按钮额外加了一个持续到导出完成为止的"导出中…"状态，而不是只依赖上面的通用点击反
  馈**：普通按钮点击后动作是瞬时的，但 `exportElementToPdf` 要跑 html2canvas+jsPDF、耗时可达数
  秒，仅有按下瞬间的反馈不够——鼠标一松开、瞬时反馈就消失了，中间这段处理时间用户依然看不出程序
  在跑。这是"点击反馈"和"长耗时操作的进行中状态"两个不同问题，分别解决。
- **Gumroad 分发形式只给离线包（zip）+ 三语说明书，不附在线网址**：用户明确选择。离线包靠
  `vite build --mode offline` 产出单个 IIFE 脚本实现双击 `file://` 直接运行，而不是附带本地服
  务器启动脚本（Windows/Mac 各一套、还依赖 Python/Node，对普通用户门槛太高）。代价是离线包
  不会自动更新，发新版需要重新打包上传。
- **首次使用引导推荐 Google Gemini，但默认服务商仍是 OpenAI 预设不变**：实测（2026-12）OpenAI
  官方 API 对浏览器直连（无论 `file://` 还是 `http://` 来源）CORS 拦截，Gemini/Anthropic/
  OpenRouter/DeepSeek 均可直连；Gemini 有免费额度，最适合 Gumroad 上的陌生用户。引导卡片的
  按钮直接 `setProvider('gemini')` 并跳到设置页，而不是改默认值（改默认值会影响已有测试和既有
  用户的预期）。`fetch` 抛出的 `TypeError`（网络断开或 CORS 拦截）统一映射为
  `errors.networkFailed`，提示换用 Gemini/OpenRouter，而不是显示原始的 "Failed to fetch"。
- **Gemini 无效 Key 返回 HTTP 400 而非 401，按响应体特征归一为 401**：`resolveEffectiveHttpStatus`
  只在 status 为 400 且响应体匹配 `valid API key|API_KEY_INVALID` 时改判为 401，否则用户在
  最推荐的服务商上填错 Key 只会看到"未知错误"。
- **「测试连接」不重试**：`testAiConnection` 只发一次极小请求，即使 503 也立即反馈——用户正盯
  着按钮等结果，45 秒的重试退避在这里不合适。
- **历史备份用带格式标记的 JSON 文件（`format: 'wanderly-history'`），导入时按 id 去重、本地
  优先**：单条损坏记录跳过并计数而不是整体拒绝；已存在的 id 跳过（本地的重命名/微调结果不被
  覆盖），所以重复导入同一文件是安全的。合并后按 `createdAt` 重新排序并同样限 50 条。
- **首次打开默认界面语言为英文（`settingsStore` 的 `language: 'en'`，`i18n` 的 `lng`/
  `fallbackLng` 同为 `en`），而不是中文**：Gumroad 面向全球用户，英文是最大公约数；仍然不做浏览
  器语言自动检测（见上面 i18n 那条），已有用户本地保存的语言设置不受影响。
- **许可证用 PolyForm Noncommercial 1.0.0，作者署名 qimeimeiqi**：用户要求"免费但不允许别人拿代码
  牟利"，并能证明代码归属。PolyForm NC 是专为软件设计的非商业许可（CC BY-NC 官方不建议用于软
  件）。`LICENSE.md` 顶部的 `Required Notice:` 行按协议要求必须随任何副本分发，因此打包脚本会
  把 `LICENSE.md` 放进 zip。归属印记分多层：源文件 SPDX 头、`package.json` 的 author/license、
  `index.html` 的 author/copyright meta、App 页脚、以及构建时用 rolldown `postBanner`（压缩之后
  才插入，不会被 minifier 删掉）写进每个 JS 产物开头的版权注释。这些印记可以被有心人删除，真正
  的归属证据是 GitHub 上带时间戳的 git 提交历史和 Gumroad 的发布记录。
- **「清空历史」改为行内二次确认，而不是浏览器原生 `confirm()`**：理由同重命名不用 `prompt()`
  ——原生弹窗阻塞页面、无法样式化、难以自动化测试。

## 待办任务清单（TODO）

剩余工作拆分成 3 个独立的 GitHub Issue 跟踪，逐项勾选状态以 Issue 本身为准，不在本文件重复维护：

1. **[#1 部署与协作流程强化](https://github.com/qimeimeiqi-hash/tripplanner/issues/1)**（原 Phase
   3）：CI 测试门槛、PR 校验工作流、fork 说明、发布记录。**建议最先执行**——是保护后两个 Issue
   改动质量的基础设施，改动范围小、风险低。
2. **[#2 前端体验打磨](https://github.com/qimeimeiqi-hash/tripplanner/issues/2)**（原 Phase 2）：
   移动端窄屏适配、加载态细化、错误提示可读性。**建议第二执行**——用户可见、与其余两个 Issue 相
   互独立，收益直接。
3. **[#3 核心逻辑加固](https://github.com/qimeimeiqi-hash/tripplanner/issues/3)**（原 Phase 1）：
   基于真实响应样本的回归测试、预算合理性校验。**建议最后执行**——依赖实际使用中积累的真实失败
   样本，天然节奏最慢，且预算校验阈值需要产品设计判断。

三个 Issue 相互独立，以上顺序是按风险/收益给出的建议，不是强制依赖关系。
