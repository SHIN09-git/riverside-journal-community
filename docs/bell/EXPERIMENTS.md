# RJ-BELL/1.0 · 复核说明

**这一页有剧透，不交给首次盲跑者。** 打分对象是固定 Git 候选与单一 HTML 包的交付证据，不是“好玩度”。不要凭本文或截图直接给分。

## 在干净目录复跑

从实际候选检出，保留其直接父提交。Node ≥22.12，先安装锁文件依赖，准备本机 Chromium 或 Edge；如不在标准位置，将环境变量 `RIVERSIDE_CHROMIUM` 指向浏览器**可执行文件的绝对路径**。测试使用已安装引擎和一次性用户目录，禁止外站点。浏览器脚本依次执行，不能混用不同提交的记录。默认输出 `output/bell-evidence`；另存证据用环境变量 `BELL_EVIDENCE` 指向新目录。

    npm ci --include=dev
    npm run build:bell
    npm run test:bell:unit
    npm run test:bell:browser
    npm run test:bell:faults
    npm run test:bell:regression
    npm run report:bell -- --evidence output/bell-evidence --contract tests/bell/acceptance-contract.json

测试在真实回环文档上操作，UI 的游戏输入不使用调试接口。不支持无浏览器时跳过。故障组单独使用内存存储、故障注入与一次性浏览器配置。旧版组合复测在新临时目录先仅恢复原基线，再加本篇，对比原类型检查、19 项专项、正式构建标识与原浏览器用例；测试结束仅移除该临时目录。依赖目录链接需要平台支持。在没有正式父提交的开发环境可用 `BELL_DEV=1` 跑前面几项，记录不能计分。

### 两条简短输入路径

1. E 到回声铃，短长短 → 试拍 → 呼叫；河湾 → 近水 → 灯台试亮同拍 → 确认发送；入闸揭帘，按实际回拍选船；手动还货 → 暂缓回村。
2. 约好任意三拍；上钟楼，同拍直接敲响，入闸前请桥工帮忙；揭帘后到观测窗拉挡板，按绳态选择；交货后定为公开调度暗号，再回木桥村。

哪边是真的由航次决定，不要把答案写进输入脚本。自动实例见 `traces/cove-quiet.json` 和 `traces/bell-open.json`，另有反光、定向及双信息模拟。按键、输入时间、界面文字、关键画面、事件父链和保存摘要另存证据，不进入玩家包。

## 证据与边界

- `run.json`：候选、父提交、Git 树、构建与包哈希，环境和各套测试运行情况。`artifacts/source-manifest.json` 有全树 Git blob 和实际文件散列。计分固定到本地审核提交；若托管服务重签提交须在独立记录核对同一父提交、同一树、相同源码与构建字节，绝不将不同树的记录拼接。
- `artifacts/return-graph.json`：逐格检查基于“闸 / 栈桥”两个开关的无向图，再对真实规约的有限商图做反向搜索。三拍按相等与否折叠，8×8 另验；预览可撤回、生成只加路不移除默认动作、文字与历史长度不决定能否到岸。覆盖两种船位与四种知识/应援关系。这里没有枚举任意长文本、损坏状态或浏览器实现。
- `artifacts/world-changes.json` 与 `artifacts/meters.json`：关动画后的可见画布差、区域框、按键到引导刷新、无黑屏抽样。同一次试拍前后记录三枚底部按钮的坐标与可用状态。对比度是指定 DOM 文本对；触摸是 390×844 的浏览器仿真，灰度是视觉缺陷仿真，不是全面无障碍认证、真机或人类学习速度。没有实测外部模型，作者仅关闭或本机模拟。
- `tests/bell/acceptance-contract.json` 是唯一权重来源。分数不达 95，或 32 项硬门中任一未过，计分器返回退出码 2，`score.json` 保留逐行原因。执行者最多提供 87 分 AUTO 的原始材料；F05 的 2 分还需要独立签收，所以前三份盲跑记录齐备前最多记 85。F02、F03、F04 另占 10。G01 只收经授权真人的匿名结果，未做就记 0。没有任何一项可由本说明替代。

## 独立复核交接

1. 先只给非实现者独立包、固定哈希和 [操作卡](BLIND-PLAYER.md)。初次记录要在给出第二次任务前封存；不发送本页、截图、代码或自动轨迹。第二次用同一冻结包换路线 / 航次，测试作者关闭与出错恢复。第三次再检查玩家的因果解释及反例尝试。发现缺陷如实记失败，不用事后补考代替首次记录。
2. 复核负责人另验角色与真实记录。把只含此次试玩的文件放到证据目录 `independent/`。签收 JSON 由负责人填写为 `independent/receipt.json`，字段如下。相对路径用 /，所有 SHA-256 为文件实际字节。不要填个人身份、密钥或旧档。每一项都要引用同一份已封存首轮日志，再附本项证物。
3. 由复核负责人核对签收字节和时间顺序，用同一目录执行下方导入与计分。导入程序只转录实际签收，脚本仅验证字段、散列、角色标签、时序和条目引用。它无法从一个字符串证明复核者是谁，人工审阅独立性仍是必要条件。

```text
contract, candidateCommit, packageSha256（与 run.json 相同）
kind: BLIND
checkedBy: root-reviewer
reviewerId: 复核者匿名代号
independentOfImplementation: true
beganAt, firstSealedAt, finishedAt: ISO-8601 时间
environment: {os, browser}
authorProvider: off
firstLog: {path, sha256}
checks: {
  F02: {status, method, assertions, artifactRefs},
  F03: {status, method, assertions, artifactRefs},
  F04: {status, method, assertions, artifactRefs}
}
每一 status 为 pass 或 fail，method 如实描述；
assertions 为非空 [{description,input,expected,actual}]，不得省略实测；
artifactRefs 为非空 [{path,sha256}]，包括 firstLog。
```

    node tests/bell/import-blind.mjs --evidence output/bell-evidence --sha256 <签收文件的SHA256>
    npm run report:bell -- --evidence output/bell-evidence --contract tests/bell/acceptance-contract.json
