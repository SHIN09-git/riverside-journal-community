# 运行与验证

[流式游戏开发](../README.md) · [离线重放四站](streaming/README.md#把同一局再玩一次) · [本机可玩样例](../REVIEW-013.md)

使用 Node.js 22.12 或更高版本。第一次读代码，建议先看[影片里的作者交稿](streaming/take.json)，再跑不接模型的四站实验。想看穿过码头以后玩家碰到的具体问题，可以直接运行本机样例。

## 从源码运行

在项目目录运行 `npm ci --include=dev`，再按 [PLAY.md](../PLAY.md) 带上当前作者参数运行 `npm run play`。启动器会在需要时构建客户端。运行 `npm run build` 和 `npm test` 可检查构建和游戏规则。纯本地模拟作者可用环境变量 `RIVERSIDE_AGENT=mock` 和 `npm start` 启动。专门重放 v0.1 原版界面的浏览器用例另需以 `RIVERSIDE_LEGACY_CLIENT` 指定该版历史构建。

构建完成后，用 Python 3 运行 `python scripts/player-package.py`，分享包与 SHA-256 校验文件会写到 `output/`。Windows 可用 `Get-FileHash .\output\riverside-journal-v0.13.0-player.zip -Algorithm SHA256` 与校验文件对照。

### Windows 上的作者重启测试

如果 `E06` 报「等待本地回放状态超时」，先看子进程能否在作者工作目录中启动。测试会在临时目录下再建世界、分支、语言和作者子目录。此次 Windows 验证中，目录过长时，即使它已经存在，Node 启动子进程仍会报 `ENOENT`。

可以在一个新的 PowerShell 窗口中用短临时目录复测。下面的设置只影响这个窗口及其子进程。关窗即可还原，无需更改游戏存档目录。

~~~powershell
$testTemp = Join-Path $env:LOCALAPPDATA 'rv-test'
New-Item -ItemType Directory -Path $testTemp -Force | Out-Null
$env:TEMP = $testTemp
$env:TMP = $testTemp
node --import tsx --test --test-name-pattern 'E06 游戏重启' tests/author-adapters.test.mjs
~~~

如果本机的用户目录也放得很深，请把 `$testTemp` 设为你有写入权限的更短路径。

## 复核首站和后续旅程

从当前源码构建玩家包后，可在独立目录安装，再运行 `node tests/player-release.mjs "<已安装的游戏目录>" --full output/installed-journey`。这条检查通过浏览器从新档走到第二站，在 `installed-journey.json` 中留下各阶段的事件、地图标识和截图。它使用固定稿，外部模型调用为零。

质量案例覆盖听演出、查失踪的乐器、去旧哨所救人，以及同一存档的三章旅程。本地可用 `node tests/journey-browser.mjs --author-play --provider=mock --case=S-01 --single-pass` 练习采集流程。对真实订阅作者运行同一案例会消耗该账号的额度。历史场景微基准 `bench:scenes` 单独测量生成时间，默认会调用真实作者。

每场保留独立记录。用 `node scripts/quality-report.mjs --out output/quality-summary "<某场的 quality-run.json>"` 离线汇总，也可以传入多个记录。汇总区分地图发布、实际进入、愿望兑现和章节结算，真人体验评分留给实际参与者。
