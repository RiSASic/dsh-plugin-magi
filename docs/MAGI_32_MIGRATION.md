# MAGI 3.2 迁移

两个用户路径经 realpath 验证指向同一工作树，不进行目录互相覆盖。3.1 工作区最初未提交，先保存完整源码、Git bundle、工作树patch及实际Profile MAGI数据，再创建本地基线提交05c8e42。开发分支为 magi32-deliberation-findings。

只新增 preferences32.json 与 v32/deliberations.json、v32/findings.json、v32/code-reviews.json，版本均1。没有重写旧核心人格、场景、路由、EvidencePacket或历史账本。旧票仍按原协议回放；新字段可选。对带 filePath 的新来源保留代码原始空白，旧证据包内容和 SHA 不被迁移改写。

设置32独立revision和原子写入；全局默认independent、Finding默认false。按场景默认协议存在新设置文档而不修改旧场景文件的哈希。设置改变影响新任务，已启动任务使用冻结快照。

实际 Web Profile 在开始时已由用户环境安装3.1，本轮只读取版本和备份，从未安装3.2或改其策略/白名单。验证使用全新临时Profile、合成数据和无Provider密钥环境。

迁移测试需验证新增文件缺失时默认值、重启恢复、旧revision冲突、旧人格和路由字节未变、旧版独立投票不增加质询，以及新运行停止后再回退。禁止两个Host同时写同一数据目录。
