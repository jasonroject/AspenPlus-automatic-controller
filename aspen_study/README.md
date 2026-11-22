# aspen-study/2 数据契约与通用模型接入

目标：任何**收敛、无错误**的稳态 Aspen Plus 模型，都能经过“发现 → 自动角色草稿 → 人工确认 → 校验 → universal-core 计算”得到能量与 LCA 结果。计算核心仍是 `analysis_web/universal-core.mjs`，本目录只定义数据契约和前后处理。

> 状态：契约 v1 草案。Aspen COM 节点路径中标注“推断”的部分尚未在真机验证，见文末清单。

## 研究包目录（aspen-study/2）

```
study/
  manifest.json            # 入口（几 KB），schemas/manifest.schema.json
  graph.json               # 模型发现结果，schemas/graph.schema.json
  roles.json               # 已确认的角色映射，schemas/roles.schema.json
  factors.json             # 本研究用到的因子（从因子库抽取），schemas/factor-library.schema.json
  cases/<case_id>.json     # 每工况一个五表 project（schema_version 1，原样交给 universal-core），schemas/case.schema.json
  results/summary.json     # 全部工况的汇总与校验结论，schemas/results.schema.json
  results/<case_id>.json   # 单工况明细（同一 schema），按需加载；非默认情景为 <case_id>__<scenario>.json
  factors.json             # 因子快照：本研究实际用到的因子值（schemas/factors-snapshot.schema.json）
  surrogate/surrogate.json # 可选：代理模型描述（schemas/surrogate.schema.json），引用 surrogate/ 下的网格文件
```

- `manifest.cases[]` 每项自带 `case_params`、`kpi`（`energy_per_fu`、`gwp_per_fu`、`efficiency`、`max_balance_ratio`）与按类别的 `completeness` 摘要，工况 × 指标热图和刷选**不需要加载分片**；`energy_edges`、`contributions`、`internal_loops`、逐块 `balance` 只在 `results/<case_id>.json`，选中工况时再加载。
- 网页首页只读 `manifest.json`（必要时加 `results/summary.json`）；其余按 `manifest.shards` / `manifest.cases[].file` 的**相对路径**懒加载（不允许绝对路径或 `..`）。
- HTL 现有 `pipeline.json` 的拆分（Coding 负责）建议直接落成一个 `aspen-study/2` 研究包：grid / robustness 放 `surrogate/`，扫描变量写进 `manifest.variables`，取代 `pipeline.js` 里写死的 `temperature_C` / `length_m`。
  - 已实现：`python -m aspen_study.pipeline_to_study`（`aspen_study/pipeline_to_study.py`）把 `outputs/htl_pipeline/pipeline.json` + `web-observations.json` 转成 `analysis_web/data/study/`；网页端由 `analysis_web/study-loader.mjs` 先读 manifest 再按需加载分片。字段缺口见 PR 说明。
- 版本规则：`schema` 字段写成“名称/主版本”。读取方遇到不认识的主版本必须拒绝；同一主版本内只新增可选字段。

## 情景、结果来源与完整度（2026-11-19 补充）

- **工况身份 = `id` + `scenario`**。manifest 必须给出 `scenarios`（如 `[{"id":"HR"},{"id":"STD"}]`）和 `default_scenario`；同一工况的不同情景是 `cases[]` 里的两条记录。**不要用 `gwp_per_fu_STD` 这类带情景后缀的字段**，校验器会拒绝。
- **`has_results`** 严格表示“五表结果文件存在”：`true` 时必须有 `file`（`cases/<id>.json`），`false` 时不得有 `file`（例如代理模型网格点或只有归档数值）。`result`（结果分片）与它无关，可选。可以用 `source` 注明来源：`aspen` / `surrogate` / `archived` / `manual`。
- **`evidence`**（可选）：`[{kind, file, sha256?, note?}]`，`kind` 如 `gate` / `observation`，即使 `has_results=false` 也可以指向校验或观测证据。
- **代理模型数据溯源**（可选）：`split`（`train` / `validation` / `test` / `fresh`）与 `source_record`（源数据中的记录标识）。
- **分配**：`method.allocation` 可以为 `null`（未声明或不适用），此时应写 `allocation_note` 说明。
- **模型身份**：`model.sha256`（Aspen 模型文件）与 `model.source_sha256`（没有模型文件时，源数据文件的哈希，例如归档的 pipeline.json）至少给一个；`model.version` 可以为 `null`。
- **代理模型**：预测网格不是 Aspen 结果。`shards.surrogate` 指向 `surrogate.json` 描述文件，网格文件由它的 `grid_files` 列出。旧写法（网格文件数组）暂时兼容，建议迁移。
- **completeness.status**：`complete` / `incomplete` / `unknown`。
  - `complete`：每个清单行都有可用因子且有分项，`contribution_coverage = 1`、没有缺失项。
  - `incomplete`：已知缺因子，只给 `lower_bound`。
  - `unknown`：只有总值、没有分项，或因子覆盖未核实（`contribution_coverage` 为 `null`）。**这种情况绝不能标为 complete**（例如从归档 GWP 总值转换来的数据）。
  - **总值规则**：`completeness.total` 和 `kpi.gwp_per_fu` 在 `complete` 或 `unknown`（已知总值、无分项）时可以填写；只有 `incomplete` 时禁止填写，改用 `lower_bound`。
  - 保留布尔字段 `complete` 以兼容，必须等于 `status == "complete"`。
- 以上跨字段规则由 `schema_check.manifest_rules` / `results_rules` 检查，`validate(x, "manifest")` 会一并执行。

## manifest 体积

manifest 随工况数线性增长：每个工况条目约 0.5–1 KB（参数 + KPI + 完整度摘要）。约 50 个工况（每个两种情景）在几十 KB 内是正常的，不必为了压缩体积而删掉热图需要的字段；超过约 1000 条记录时再考虑按情景拆分 manifest 或把摘要移到 `results/summary.json`。大块数据（桑基边、贡献、逐块衡算、代理网格）始终放在分片里。

## 各文件要点

| 文件 | schema 标识 | 说明 |
| --- | --- | --- |
| manifest.json | `aspen-study/2` | 模型身份（SHA-256）、契约版本、变量、gate 结论、工况索引、分片路径 |
| graph.json | `aspen-model-graph/1` | 块（类型、端口、负荷/功率读数）、流股（类别、起止、总量、组分质量流）、组分（CAS）、收敛状态 |
| roles.json | `aspen-roles/1` | 流股角色（feed/product/emission/waste/…）、设备角色与公用工程、功能单位、分配、置信度与来源（auto/override） |
| cases/*.json | `schema_version: 1` | 与 `universal-core.mjs` 的 `TABLES` 完全一致 |
| results/*.json | `aspen-results/1` | gates、`energy_edges`、`internal_loops`、`balance`、`completeness`、`contributions`、`case_params`、`method` |
| factors.json | `aspen-factors-snapshot/1` | 实际使用的因子：id、value、unit、impact_unit、source、year；results 只写 `factor_id` |
| surrogate/surrogate.json | `aspen-surrogate/1` | 代理模型类型、输入范围、目标、训练/验证划分与指标、数据来源、网格文件；**与 Aspen 结果分开** |
| 因子库 | `aspen-factor-library/1` | 按 CAS / 别名 / 公用工程 / 地区匹配；带 `source`、`year`、`status` |

## 约定

- **符号**：块的 heat/work 以进入块为正，冷却与对外做功为负（与现有核心一致）。`energy_edges.value` 是非负的流量大小，方向由 `source → target` 表达。
- **单位**：graph 与 case 分片保留原生值和原生 `UnitString`，只在 universal-core 中换算一次；results 中已换算的量在字段名或 `unit` 中写明。
- **桑基图**：`energy_edges` 必须无环（只含公用工程→设备→产品/损失）；内部换热（HeatX 两侧都在流程内）和循环物流放进 `internal_loops` 并附 `annotation`。
- **缺失因子**：类别标 `status: "incomplete"`，列出 `missing`，`total` 为空，已知部分之和只作为 `lower_bound`，**绝不补 0**。
- **占位因子**：因子库中 `value: null` / `status: "placeholder"` 的条目不参与计算；`proxy: true` 的贡献需要在界面上单独标出。
- **人工确认**：产品流股与功能单位无法可靠推断，`roles.review.state` 必须是 `reviewed` 才输出 LCA 结果（G4）。

## Python 模块

| 模块 | 作用 |
| --- | --- |
| `schema_check.py` | 标准库实现的 JSON Schema 子集校验器（无需 jsonschema 依赖） |
| `classifier.py` | 基于 graph.json 的角色自动分类（带置信度与理由） |
| `overrides.py` | 合并 `roles.yaml` / `roles.json` 用户覆盖 |
| `factors.py` + `factor_library/library.json` | 因子库加载与匹配 |
| `validation.py` | G1 收敛/无错、警告、G2 完整性、G3 块级与边界衡算、G5 因子覆盖 |
| `build.py` | graph + roles + 因子 → 五表 project 与 results（含可视化字段） |
| `adapters/` | 仿真器适配器接口；`mock.py` 读取 graph 夹具；`aspen_com.py` 是已在真机验证的 Aspen COM 适配器，`aspen_rules.py` 是节点配方/单位/状态规则（纯 Python，可无 Aspen 测试），`aspen_process.py` 只清理本次启动的 Aspen 进程，`errors.py` 是中文错误类型 |
| `advice.py` / `probe_compat.py` | 规则式模型建议（`advise`，`aspen-advice/1`）与 1.0→1.1 升级（`upgrade`）；规则表在 `analysis_web/data/aspen-advice-rules.json`，浏览器端 `analysis_web/aspen-advice.mjs` 读同一份 |
| `probe.py` | 一键体检（`python -m aspen_study probe`）：运行状态 + 逐块能量表 → `probe-summary.json`（`aspen-probe/1.1`）+ `graph.json` + 可选研究包 |

运行测试（Linux 即可，不需要 Aspen）：

```bash
python -m unittest discover -s aspen_study/tests -t .
```

## 命令行

```bash
# 一键体检（Windows + Aspen Plus + pywin32；在仓库根目录运行）。只在临时副本上开私有文档，源文件不改
python -m aspen_study probe path\to\model.bkp [--out-dir DIR] [--timeout 1200] [--calorie-J 4.1868] [--no-study] [--json]
# 退出码：0 正常/有警告；1 运行有错误（结果不可信）；3 Aspen 不可用/打不开/超时（中文提示）
```

输出目录：`probe-summary.json`（状态 ok/warning/error、逐块消息、逐块能量原生值 + kW、合计、未验证读取清单）、`graph.json`、`roles.json`、`study/`（需要 Node.js；失败不影响前两者）。

```bash
# 自动分类 + 合并覆盖（roles.yaml 需要 PyYAML；也可用 roles.json）
python -m aspen_study.cli classify --graph graph.json --override roles.yaml --out roles.json
# 生成 aspen-study/2 研究包（需要 Node.js 调用 universal-core）
python -m aspen_study.cli assess --graph graph.json --roles roles.json --study-id demo --out-dir study/ [--factors my-factors.json] [--calorie-J 4.1868]
```

## 结果包与本机模式

`probe-summary.json`（必需，1.1；1.0 经 `upgrade_summary` 读取）+ 可选的 `graph.json`、`roles.json`、`advice.json` 是本机模式和在线上传共用的输入（zip 或散文件）；本机模式用 `advice.advise` 生成 `advice.json`，文件不一致（`advice.package_problems`）则不生成结果包。读写与校验：`aspen_study/result_package.py`；本机入口：`python serve_web.py --local`（`POST /api/local/probe`）。详见 `docs/使用指南.md` 的“一个结果包”。

```bash
python -m aspen_study.result_package check <文件夹|包.zip|json>
python -m aspen_study.result_package zip <probe 输出文件夹> -o 包.zip
```

## 节点路径验证（尚未在真机核对的块类型）

`python -m aspen_study.verify_nodes {find,verify,check}`；真机步骤见 `docs/Aspen节点验证.md`，夹具放在 `aspen_study/tests/fixtures/live/nodes/`，`test_live_node_fixtures.py` 在夹具出现前全部跳过。

## aspen-probe/1.1 与模型建议（advise）

**1.1 相对 1.0**（`probe_compat.upgrade_summary` / `python -m aspen_study upgrade` 能把 1.0 文件离线升级；`advise` 直接读 1.0 或 1.1）：

| 字段 | 1.0 | 1.1 |
| --- | --- | --- |
| `totals_complete` | 早期文件可能缺失 | 必有（无读取缺口且无未登记块类型） |
| 块消息 | `messages[]`（BLKMSG + 消息行混在一起，最多 12 行） | `blkmsg`（字符串或 null）+ `per_error[]`（最多 12 行）+ `per_error_total`（真实行数）；`status` 仍由 BLKSTAT 派生 |
| `energy_gaps` | 字符串数组 | `[{block, path, reason}]` |
| `unverified_paths` | `discovery.unverified_paths`（字符串） | **顶层** `[{block, path, reason}]`（block 为 null 表示全局） |
| 能量项 | — | `verified: true/false`（该节点是否已在真机验证；没有映射时一律 false） |
| `group_totals` | — | `heating / cooling / shaft_work / internal_exchange / overall`，每项 `{kW, complete}`；任一成员 kW 为 null 则该项 kW 为 null；`overall` = 加热 + 冷却（负）+ 轴功的带符号净值，**不含内部换热**，不是总能耗 |
| `totals_kW` | 有 | 保留（兼容旧读者；`work` 即 `shaft_work`） |

从 1.0 升级时：`blkmsg` 按“首行不缩进”推断，`per_error_total` 为 null，`verified` 按 `aspen_rules.RECIPES` 推出，输出带 `migrated_from: "aspen-probe/1"`。`advice` 不写进 summary，单独是 `advice.json`。

**与批量结果（`batch_runner`）的字段对照**：批量结果每块 `status / blkstat / messages`；1.1 的 `messages` 等于 `([blkmsg] if blkmsg else []) + per_error`，`status`、`blkstat` 同名同义。

**模型建议**：

```
python -m aspen_study advise probe-summary.json [--graph graph.json] [--roles roles.json] [--out advice.json]
```

只用探针里真实存在的字段，不带任何排放因子或外部数值。每条建议 `{id, rule, severity(info|suggest|warn|critical), category, target(块/流股 id 或 "global"), title_zh, detail_zh, action_zh, evidence[{path, value, unit?}], confidence}`；`evidence.path` 是 JSON Pointer（`probe-summary.json#/blocks/1/status`），指向升级到 1.1 之后的视图。`confidence`：`verified` = 直接来自探针字段/消息原文；`heuristic` = 含阈值或经验推断（热点占比、热集成上界等）。输出确定性（无时间戳），Python 与 JS 对拍必须逐字段一致。

分析前会做与 `result_package.validate_package` 同语义的一致性检查（`advice.package_problems`）：同一模型 sha256、块/流股 id 一致、`source_unchanged` 不为 false，否则拒绝并给出中文原因。与 `result_package` 的区别：这里 `graph.json`、`roles.json` 可缺——缺了就跳过热集成/物料守恒/LCA 检查，并在建议里说明。

规则（`analysis_web/data/aspen-advice-rules.json` 里改文案或阈值，不用改代码）：状态与收敛 `status.error / incomplete / global-warning / source-modified`、`block.unmatched-* / status-unknown`、`convergence.not-converged / max-iterations / mass-balance`；物性相态 `thermo.phase-stability / flash-unreliable / outlet-flash-problem / property-missing`；反应 `reaction.rate-zero`；单位 `units.non-si-set / calorie-definition / kw-null`；能量 `energy.hotspot / warning-share / internal-exchange / none / block-missing`；热集成 `heat-integration.overlap / none / data-missing / temperature-cross`；数据完整性 `data-completeness.*`；LCA 就绪度 `lca-readiness.*`。块状态为 ok 但消息里仍有已知问题（如 heatrecovery 的 HEATCHAG）时降为 suggest 并注明。

最终 schema 同步放在 `analysis_web/schemas/aspen-probe-1.1.schema.json`、`aspen-advice-1.schema.json`（测试保证和 `aspen_study/schemas/` 一致；改 schema 后请重新复制）。夹具：`tests/fixtures/probe/`（heatrecovery 有警告 + graph + roles 草稿，mch 干净；`*.v1.0.json` 是原始 1.0 输出，`*.advice.json` 是 Python 的黄金输出，JS 测试与之对拍）。**mch 没有 graph.json**：当时的真机运行只留下 summary，下次在装有 Aspen 的电脑上跑 `probe` 会重新生成。

## 自动分类规则（摘要）

- **块**：按 Aspen 块模型名映射（Heater/HeatX/Flash2/RadFrac/RStoic…/Pump/Compr/Mixer/Valve）。HeatX 有两股物料进口 → `internal_recovery`（外部 Q=W=0，交换热只进 `internal_loops`）。正负荷按出口温度 + 10 K 推荐 LP/MP/HP 蒸汽或加热炉，负负荷推荐冷却水或冷冻，置信度 0.55–0.6，**必须确认**。泵/压缩机 → 电力；负轴功 → 透平（默认不抵扣）。
- **流股**：来自 BOUNDARY → 进料；两端都在同一块循环内 → 循环（经过双侧换热器的环路视为热集成，不算循环）；出口按名称关键词与组成判断排放（不凝气 ≥ 50%）/ 废水（水 ≥ 80%）/ 产品候选。**产品与功能单位永远需要人工确认**。
- **冷却公用工程**按“服务”计入 `material` 类清单，不计入外购能量强度（外购热 + 电）。
- 排放流按组分拆分；N2/O2/Ar/H2O/He 视为惰性跳过，其余组分没有因子就进入 `missing`。CO2/CH4 需要声明 `carbon_origin`（fossil/biogenic），否则不匹配任何因子。

## Aspen COM 适配器：真机验证记录（2026-11-19，Aspen Plus V15，`Apwn.Document.41.0`）

验证模型：`heatrecovery.bkp`（Heater/HeatX/Flash2/Pump/RPlug/Valve，MET 单位集，有警告）与 Aspen 自带示例 `mch.bkp`（RadFrac，ENG 单位集，无警告）。

| 项目 | 结论与证据 |
| --- | --- |
| 块类型 | `\Data\Blocks\<id>` 的 `AttributeValue(6)` 返回模型名（`Heater`/`HeatX`/`Flash2`/`Pump`/`RPlug`/`Valve`/`RadFrac`）；节点的 `Value` 是描述文字，不是类型 |
| 连接 | `\Data\Blocks\<id>\Ports\<端口>(IN|OUT)` 的子节点名就是流股 ID；`\Data\Streams\<id>\Ports\SOURCE|DEST` 读不到值，不能用 |
| 流股类别 | `\Data\Streams\<id>` 的 `AttributeValue(6)` = `MATERIAL`（HEAT/WORK 未见样本） |
| 单位 | **永远读节点自己的 `UnitString`**。MET 的热负荷是 `cal/sec`，不是 kW；`\Data\Setup\Global\Input\INSET/OUTSET` 给出单位集名。1 cal = **4.1868 J**：同一结果在 MET（HMX_FLOW −81613.3056 cal/sec）与 SI（−341698.588 W）下各读一次，比值 4.18680000 |
| 加热/冷却/闪蒸 | `QCALC`（有向量占位问题的节点 `Dimension>0`，`Value` 恒为 1，必须跳过） |
| HeatX | `HX_DUTY`；`DUTY_HOT/DUTY_CLD` 是 Dimension=1 的占位 |
| 泵 | `ELEC_POWER` / `BRAKE_POWER` / `WNET` 都存在（kW） |
| RPlug | `QCALC` 是标量；`B_TEMP`/`B_PRES` 是剖面（`B_TEMP\MIXED` 有 101 个点，`Value` 恒为 1），出口取最后一点 |
| RadFrac | `COND_DUTY`、`REB_DUTY`（见 mch.bkp 的读数） |
| 状态 | `BLKSTAT`：0 正常、2 警告（与 .rep 的 “completed with warnings: COOLER REACTOR VALVE” 完全一致）；`BLKMSG` 是一句话原因；块 `Output\PER_ERROR` 是消息文本集合（`Value=1` 只是占位，要遍历 `Elements`）；`Run-Status\Output\PER_ERROR` 是运行报告摘要行；`UOSSTAT2`：8 正常（mch）、10 有警告（heatrecovery），9=有错误来自第三方文档、未见样本 |
| 不能用的码 | `CVSTAT` 不是通过/失败码（heatrecovery=0、干净的 mch=2）；`PER_ERROR` 的 `Value`=1 不是错误数 |
| 运行 | `Engine.Reinit()` 后 `Engine.Run2(1)` 异步 + 轮询 `IsRunning`；`doc.Export(2, path)` 可导出 .rep |
| 进程 | `doc.ProcessId` 是本次启动的 AspenPlus.exe；`Close(False)` 后进程自行退出 |

仍未验证（适配器会把用到的未验证节点写进 `discovery.unverified_paths`）：Compr/MCompr/RStoic/RYield/RGibbs/RCSTR/Flash3/Decanter/MHeatX 的负荷节点名；透平的功符号；HEAT/WORK 流股的 duty；非 MIXED 子物流（CISOLID/NC）；汽相分率；公用工程对象；`.apw/.apwz`（见下）；`BLKSTAT` 的其他取值（1、4 等，当前一律按错误处理）。

`.apw`：默认拒绝并提示“另存为 .bkp”；`AspenPlusCOMAdapter(verified_open_methods={".apw": "InitFromFile2"})` 可在验证后启用。

## 夹具

- `tests/fixtures/htl.graph.json`：HTL 流程形状，数值取自 `analysis_web/data/universal-htl.json`（原生运行 T325p00_L8p50）；组分质量拆分为夹具假设。
- `tests/fixtures/distillation.graph.json`：苯/甲苯精馏，人工配平的算术夹具，不是 Aspen 运行结果。
- `tests/fixtures/errored.graph.json`：同一精馏但未收敛，用于验证拒绝。
