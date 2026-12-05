# 替玩家启动《河岸行记》

在包含 `package.json` 的项目根目录运行 `npm run play`。把命令成功返回的本机网页链接发给玩家。

## 首次安装

1. 将源码解压或下载到固定目录。已有安装时，使用原目录。
2. 安装 Node.js 22.12 或更新版本及 npm，再运行 `npm ci --include=dev`。
3. 默认使用已登录的 Codex CLI。找不到 CLI 时，可在项目根目录安装一份。如果设置过 `RIVERSIDE_RUNTIME_DIR`，用该目录下面的 `author-cli` 作安装路径。

   ```sh
   npm install --prefix ./runtime/author-cli --no-save --package-lock=false @openai/codex
   ```

4. 运行 `npm run play`。如果提示登录，用 `codex login` 打开官方登录页，让玩家本人授权，再运行 `npm run play`。如果 CLI 装在运行目录里，用 `node` 执行该目录下的 `author-cli/node_modules/@openai/codex/bin/codex.js login`。

已登录却仍收到提示时，用 `RIVERSIDE_CODEX_PROFILE_DIR` 指向玩家原来的 Codex 配置目录。若 Windows 上只能找到 npm 命令包装器，可用 `RIVERSIDE_CODEX_BIN` 指向实际的 `bin/codex.js`。

## 选择后台作者

如果玩家指定其他作者，首次启动前设置 `RIVERSIDE_AGENT`。例如在 PowerShell 中设置 `$env:RIVERSIDE_AGENT='deepseek'`。在游戏的「新地图进度」里展开「以后制作地图用哪位作者」，可更改后续任务。

运行 `node scripts/author-probe.mjs <渠道>` 检查本机命令和连接配置。省略渠道可检查全部可选路线。探测无需调用模型。已登记的服务通过本机 AI 清单读取配置。[模型、档位和连接配置](src/server/author-settings.mjs) · [作者用量上限](src/server/author-usage.mjs)

## 继续旧档和排查错误

沿用原浏览器、游戏地址和运行目录。如果原安装设置过 `RIVERSIDE_RUNTIME_DIR` 或 `RIVERSIDE_PORT`，继续使用原值。启动日志在运行目录的 `play.log`。

更新源码后，在原目录运行 `npm run build`。若启动器提示旧服务仍在运行，等玩家保存并结束本次游玩，关闭原游戏服务，再执行 `npm run play`。

本地模拟试玩可设置 `RIVERSIDE_AGENT=mock` 后运行 `npm start`。如果还要继续已有旅程，请为模拟服务另设 `RIVERSIDE_RUNTIME_DIR` 和 `RIVERSIDE_PORT`。
