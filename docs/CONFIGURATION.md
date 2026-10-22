# 使用与配置

打开原 MAGI 面板，点击“单元配置”；详细和端末模式均有入口。三卡可独立选择模型、编辑人格、保存、恢复默认。保存状态与当前已保存路由分开显示；关闭设置返回原模式。进行中的投票使用启动时快照，修改只影响下一次投票。

## 配置优先级

1. profile `cordis.patch.yml` 中的 MAGI config 是基础配置，保留全局 provider/model、personasDir、ledgerDir、timeout 等。
2. 插件 `settings.json` 只覆盖实际保存过的单元 route/人格。未保存单元继续读 profile 配置。界面保存后以该层为准，重启仍生效。
3. 单元 route：`fixed` 使用自己的完整 provider/model；`default` 绕过全局并读取 DSH 默认；`legacy` 使用完整旧全局配对，两者都空时读取 DSH 默认。未填写单元相当于 legacy。
4. 单元人格：持久化已保存 Markdown/恢复内置标记 → legacy `personasDir/<unit>.md` → 内置默认。恢复默认会主动选内置，即使原目录仍有自定义人格；不删除旧文件。
5. 公共契约：legacy `personasDir/contract.md` → 内置；最后追加不可变解析要求。界面不支持修改契约。

空 provider/model 不能用来模拟 default；fixed 必须成对且非空。错误配对会被拒绝，不会调用另一模型。推理字段省略表示模型默认；default 路由也跟随 DSH 默认 reasoningEffort，固定路由不会继承其他模型的推理选择。

基础配置示意（ID 必须从本机目录选择，此处不预置任何厂商）：

```yaml
- id: magi
  name: dsh-plugin-magi
  config:
    # 可省略；默认取当前 profile/cordis.patch.yml 同级 .magi/settings
    dataDir: /absolute/path/to/profile/magi-data
    provider: ''
    model: ''
    unitRoutes:
      melchior: { mode: default }
      balthasar: { mode: legacy }
      casper: { mode: default }
```

通过界面选择 fixed 时从 `GET /magi/api/models` 动态取 options，Provider 切换会清空旧 model 和 effort。目录没有数据时切换“手动输入 ID”；有非空目录的 provider 会拒绝目录外 model。注册失效/缺失凭据/上游拒绝以实际调用错误为准。

## 文件位置与回收

本机默认数据目录：`$DSH_HOME/profiles/<profile>/.magi/settings`。只在 profile 中给 `dataDir` 设可信的绝对路径，不支持通过 HTTP 改路径，符号链接目录被拒绝。目录需由运行 DSH 的用户可写。

- `settings.json`：version/revision/unitRoutes/personas，原子提交。
- `<64位sha>-<unit>.md`：人格版本正文，可核对 SHA256。旧版本与未提交孤立文件不会自动删除。
- 原账本仍在 `resolve(process.cwd(), ledgerDir)`，默认 `.magi`，本次没有移动或迁移历史数据。
- 原 personasDir 四份 Markdown 不被界面保存/恢复操作覆盖。

想重新让某单元 route 跟随 profile：界面选择相应继承模式。想彻底移除持久化覆盖：停止实例，备份并编辑 manifest 对应键，保留合法 version/revision 后重启；不要同时运行多个实例编辑此目录。

## API 兼容扩展

旧 `vote/events/history/result/config/personas/debug` 路径保留。生产使用同一 DSH 浏览器认证 cookie；非浏览器客户端须使用已认证会话。未认证 401，Host/Origin 不信任 403。

`GET /magi/api/config` 返回原 config 子集并增加 unitRoutes、routes、revision、writable。`GET /personas` 保留 dir/units/contract，每台含 prompt/source/sha256/chars/fileKey。`GET /models` 仅返回公开目录字段。

保存本单元时发送 `PUT /magi/api/config` 或兼容扩展的 `PUT /magi/api/personas`：

```json
{
  "revision": 0,
  "unit": "melchior",
  "route": { "mode": "default" },
  "prompt": "本单元的人格正文"
}
```

route/prompt 可单独保存。恢复人格发送 `{revision, unit, reset:true}`，不能同时发 prompt。revision 过期返回 409，须重新载入后审核保存。route 仅允许 mode/provider/model/reasoningEffort；请求不接受路径、密钥或其他模型参数。正文最多 32000 字符，ID 最多 256 字符，请求体最多 1000000 字节；白名单单元仅 melchior/balthasar/casper。PUT 要求有效同源 Origin 及 application/json。

模型错误、超时与无效 JSON 明确标记 degraded；结果中 attempts 显示实际发起请求次数及路由。token 未提供时显示未知，费用始终未知，未引入猜测价格。隐藏 reasoning 不输出到默认错误日志。
