# SARIF 2.1.0

本地 JSON、Markdown、SARIF 导出均可在无 GitHub 权限时使用。GET /magi/api/findings?format=sarif 返回独立日志，保留 ruleId、ruleIndex、文件相对URI、start/endLine、level、partialFingerprints，以及 Finding ID、原严重度、状态、验证与 commit。

critical/high → error，medium → warning，low/info → note。不能把定位已验证自动标记为漏洞已证实。敏感绝对仓库根不作为 URI 导出，repositoryId 为散列。

验证使用 OASIS 发布的完整 Draft-07 Schema，原件保存于 test/schemas/sarif-schema-2.1.0.json，测试使用 Python jsonschema 的格式校验器。来源：[OASIS SARIF 2.1.0 Schema](https://docs.oasis-open.org/sarif/sarif/v2.1.0/os/schemas/sarif-schema-2.1.0.json)。没有用手写简化 Schema 冒充正式验证。隔离验证机器需安装 Python jsonschema；本机已有，不会在修复核验过程中自动安装。

本轮不上传 Code Scanning，不创建 Release，不修改仓库功能权限。后续如启用 GitHub 集成，必须先核实目标私人仓库的 Code Scanning 功能、访问授权与数据范围，上传需单独明确启动。
