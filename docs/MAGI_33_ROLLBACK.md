# 3.3.0-beta.2 回滚

备份根目录（本机，权限 700，文件 600）：

`$HOME/projects/ai/magi-private-backups/magi33-beta2-20261026T211606`

内容仅包括：`profile-magi/`（MAGI 设置、人格、审计、评审）、`ledger/`、`profile-config/`、`old-package/dsh-plugin-magi-3.3.0-beta.1.tgz`、最小 `runtime/`、`manifest/`。不含凭据、完整进程环境、host state/storages。

## 校验

```bash
ROOT="$HOME/projects/ai/magi-private-backups/magi33-beta2-20261026T211606"
python3 - "$ROOT" <<'PY'
import json,hashlib,sys
from pathlib import Path
r=Path(sys.argv[1]); m=json.loads((r/'manifest/files.json').read_text()); bad=[]
for rel,v in m.items():
    if rel.startswith('manifest/'): continue
    p=r/rel
    if v['kind']=='file' and (not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest()!=v['sha256']): bad.append(rel)
print('ok' if not bad else bad)
PY
```

## 回滚（需用户明确允许停止/重启）

1. 另存试用后的 `.magi` 与账本，不能删除新数据。
2. 停止目标 Web Host（不得 SIGKILL）。
3. 用旧 tgz 走官方安装器：

```bash
dsh plugin --profile web add "$ROOT/old-package/dsh-plugin-magi-3.3.0-beta.1.tgz" \
  --ignore-scripts --offline --save-exact
```

4. 恢复 `profile-magi` 到 `$HOME/.dsh/profiles/web/.magi`，恢复 `ledger` 到 `$HOME/.magi`；不要把整个目录 rm。
5. 用最小环境重启原 Web；确认版本、三路模型、三份 Prompt 哈希、五场景、账本与 Policy 恢复。

旧版会忽略新增 `appearance` 与 `caseTitle`；保留试用后副本以便审计。
