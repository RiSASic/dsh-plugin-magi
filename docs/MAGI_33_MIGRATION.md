# 3.1 → 3.3 迁移

正式Web原先为3.1.0-alpha.1，本轮不能假设已部署3.2。迁移无需运行中间版本。

SettingsStore的settings.json、三路路由、人格文件、v3/profiles.json、v3/policy.json、历史账本和EvidencePacket结构不改。现有偏好和场景不覆盖；没有旧值时质询总开关关闭，综合器enabled=false/mode=on_demand，UI继承DSH。

preferences31 schemaVersion=1追加deliberator。旧文件缺字段时原子追加并将revision增加一次；再次启动不重复迁移。language.output扩展枚举，旧input原样保留。preferences32沿用alpha.2迁移，只补缺失开关。3.1不存在preferences32时使用关闭的缺省配置。

新数据仅在v32（Finding/质询）与v33（综合报告）及已有evaluations目录；没有长期记忆数据库。旧历史缺少profile/trace/evidence等字段仍可显示，综合器只总结实际可用资料，不能补造历史。

部署前将实际MAGI数据复制到隔离恢复目录，验证档案SHA256与还原字节一致；对复制的Settings31/32运行迁移两次，检查幂等且不修改原路由、人格与策略。升级后将原有文件逐项与备份比较，新文件/明确迁移字段单独记录。与升级前不一致的Policy/白名单不能自动接受。

回退3.1时恢复升级前preferences31（若原先不存在，应将新文件移入备份而非让旧严格schema读取新增字段）。preferences32/v32/v33旧版不读取，可保留只读审计副本。所有恢复先保留升级后数据，不删除用户新成果。
