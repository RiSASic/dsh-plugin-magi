# MAGI 1.0.1 EVA 日语终端

2026-10-29 至 2026-10-30。范围仅 EVA 主端末、三贤人状态、端末栏、简短按钮与提示；详细模式、设置、展开的错误诊断保持 DSH 当前语言。技术标识、模型名、Provider 名、voteId、日期、URL、路径、JSON 和用户原文不清洗。

固定文字集中于 `lib/client.js` 的 `MAGI_TERMINAL_TEXT`，通过 `terminalText` 调用。没有全局重写翻译函数，也没有对动态字符串删除标点。原来的 `t()` 继续用于设置与详细解释。`normalizeOpinion` 现保留 errorKey/errorDetail/status/attempts，避免过滤和诊断信息在 Client 丢失。

无敬语、标点、全角空格和换行的专项校验通过。多个状态用半角空格拼接；数字票数中的冒号和原文中的标点属于数据，保持原样。字体子集 cmap 覆盖新文案全部字符，字体文件、三盾形状与动画 CSS 未改。

## 全部固定文案及对照

| 键 | 1.0.0 日语资源或原标识 | 1.0.1 固定端末文案 |
|---|---|---|
| `main.standby` | ── 待機 ── | 待機中 |
| `main.deliberating` | 審議中 | 審議中 |
| `main.thinking` | 分析中 | 思考中 |
| `main.proposal` | 提訴 | 提訴 |
| `main.verdict` | 決議 | 決議 |
| `main.failure` | 故障 | 表決失敗 |
| `main.pendingLabel` | 判断待ち | 待決 |
| `main.unanimous` | ・全員一致 |  全会一致 |
| `main.shortPlaceholder` | 審議事項…（Enterで投票） | 審議事項入力 |
| `main.questionLabel` | 議題 | 審議事項 |
| `main.normal` | 通常 | 通常 |
| `main.critical` | 重要 | 重要 |
| `criticality.normal` | 通常 | 通常 |
| `criticality.critical` | 重要 | 重要 |
| `main.voting` | 投票中… | 表決中 |
| `main.submit` | 投票 | 審議開始 |
| `main.back` | ← 会話に戻る | 戻る |
| `main.records` | 記録と承認待ち | 記録 |
| `main.detail` | 詳細 | 詳細 |
| `main.terminal` | 端末 | 端末 |
| `main.recordDetails` | 案件の詳細とエビデンス | 審議詳細 |
| `main.coreComplete` | 表決完了。 | 表決完了 |
| `main.corePartial` | 未応答のユニットがあります。 | 表決一部失敗 |
| `main.unsaved` | 記録は未保存です。 | 記録失敗 |
| `main.critiqueIncomplete` | 質疑未完了。初回意見を保持しました。 | 質疑未完了 |
| `main.synthesisUnavailable` | 統合報告は利用できません。 | 統合失敗 |
| `main.retryUnit` | ユニットを再試行 | 再試行 |
| `main.retryCritique` | 質疑を再試行 | 質疑再試行 |
| `main.sessionOptions` | 今回の審議設定 | 審議設定 |
| `main.defaultScene` | 既定のシナリオ | 既定場面 |
| `main.evidenceSet` | エビデンス入力済み | 証拠指定 |
| `main.scene` | 今回のシナリオ | 場面 |
| `cd.protocol` | 今回の方式 | 審議方式 |
| `main.inherit` | 継承・自動選択 | 設定継承 |
| `main.evidenceId` | エビデンスパケット ID | 証拠ID |
| `evidence.optional` | 任意・空欄で従来モード | 任意 |
| `cd.crossOff` | 質疑：全体設定で無効 | 質疑停止 |
| `cd.crossOn` | 質疑：有効 | 質疑有効 |
| `cd.crossSceneOff` | 質疑：このシーンでは自動質疑が無効 | 場面質疑停止 |
| `main.sceneInheritHelp` | 空欄なら設定の既定シナリオと方式を使用します。 | 設定継承中 |
| `protocol.independent` | 独立投票 | 独立表決 |
| `protocol.selective_critique` | 選択的相互批評 | 選択質疑 |
| `protocol.full_critique` | 完全相互批評 | 完全質疑 |
| `protocol.short.independent` | 独立 | 独立 |
| `protocol.short.selective_critique` | 選択 | 選択質疑 |
| `protocol.short.full_critique` | 完全 | 完全質疑 |
| `stance.approve` | 承認 | 賛成 |
| `stance.reject` | 拒否 | 反対 |
| `verdict.APPROVE` | 承認 | 承認 |
| `verdict.REJECT` | 拒否 | 拒否 |
| `verdict.VETO` | 否決 | 否決 |
| `verdict.INCOMPLETE` | 未完了 | 判定保留 |
| `cd.progress` | 質疑の進捗 | 質疑中 |
| `phase.initial` | 独立投票 | 初回表決 |
| `phase.disagreement-detection` | 相違の検出 | 論点照合 |
| `phase.claims-extraction` | 独立端末文案 | 主張抽出 |
| `phase.critique` | 対象を絞った質疑 | 質疑中 |
| `phase.revision` | 独立した再判断 | 再判定 |
| `phase.finished` | 終了 | 審議終了 |
| `eval.cancel` | 実行を中止 | 中止 |
| `terminal.error` | 独立端末文案 | 処理失敗 再試行可能 |
| `terminal.network` | 独立端末文案 | 通信切断 再接続中 |
| `terminal.filtered` | 独立端末文案 | 出力制限 |
| `terminal.synthesis` | 独立端末文案 | 統合中 |
| `terminal.history` | 独立端末文案 | 記録読込 |
| `terminal.noResult` | 独立端末文案 | 表決結果なし |
| `terminal.case` | CODE | 案件 |
| `terminal.file` | FILE | 系統 |
| `terminal.protocol` | EX_MODE | 方式 |
| `terminal.priority` | PRIORITY | 重要度 |
| `terminal.vote` | VOTE | 表決 |
| `scene.general` | 一般的な判断 | 総合 |
| `scene.research` | 研究の判断 | 研究 |
| `scene.code` | コード開発 | コード |
| `scene.life` | 人生の判断 | 生活 |
| `scene.operations` | 操作安全 | 運用 |

## 真实 Chromium 三语言验证

测试命令 `node tools/test-maintenance-browser.mjs dist/magi101`。宿主 DSH 0.2.1-rc.3，1440×1000，真实隔离 DSH_HOME。模型为合成 LlmAdapter，不能称为截图时调用了真实 Provider。三语言各 14 个场景，共 42 个状态记录及截图，零 Runtime 异常；容器无横向溢出，三单元名称保留。网络断开由隔离 Host 正常停止制造，未停止生产 Host。

每种语言覆盖：待机、投票中、三票完成及赞成、critical 否决、三模型失败、Provider 过滤、失败单元重试、保存失败、质询中、质询失败、第四综合器运行、通信切断、历史载入、详细模式。赞成截图同时验证三票完成，不把它重复计为两个测试。

| DSH 语言 | 赞成及完成 | 质询失败 | 通信切断 | 详细模式 |
|---|---|---|---|---|
| zh-CN | [截图](maintenance101/zh-approve.png) | [截图](maintenance101/zh-critique-failure.png) | [截图](maintenance101/zh-network-disconnect.png) | [截图](maintenance101/zh-detail.png) |
| en | [截图](maintenance101/en-approve.png) | [截图](maintenance101/en-critique-failure.png) | [截图](maintenance101/en-network-disconnect.png) | [截图](maintenance101/en-detail.png) |
| ja | [截图](maintenance101/ja-approve.png) | [截图](maintenance101/ja-critique-failure.png) | [截图](maintenance101/ja-network-disconnect.png) | [截图](maintenance101/ja-detail.png) |

![英文 DSH 下的固定日语端末](maintenance101/en-approve.png)

![日语质询未完成 核心三票仍有效](maintenance101/ja-critique-failure.png)

全部截图见 `docs/maintenance101/`；机器结果见同目录 `browser-result.json`。仅包含隔离合成数据，无生产会话、登录令牌或凭据。视觉抽查三语言截图通过；未对所有操作系统的字体栅格化做逐像素比较。
