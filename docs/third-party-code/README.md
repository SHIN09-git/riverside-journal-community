# 第三方代码许可

[THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) 收录了 `package-lock.json` 中常规 npm 依赖的许可证和声明，包括开发工具。系统和架构专用包由 npm 按需安装。源码包和玩家分享包不包含 `node_modules/`。

| 随编译结果交付的代码 | 许可与来源 |
| --- | --- |
| Phaser 3.90.0、EventEmitter3 5.0.4 | npm 包采用 MIT。Phaser 同时内含改写的 Matter.js、Earcut 2.2.4、Simplify.js 等，分别保留各自的版权和许可条款。见 [Phaser 附加声明](upstream/phaser.txt)。 |
| Zod 4.1.13 | MIT。见 [Zod 许可](https://github.com/colinhacks/zod/blob/v4.1.13/LICENSE)。 |
| QuickJS 的 JS 接口和打包模块 0.32.0 | `quickjs-emscripten-core`、`@jitl/quickjs-ffi-types` 和 `@jitl/quickjs-singlefile-cjs-release-sync` 采用 MIT。见 [quickjs-emscripten 许可](https://github.com/justjake/quickjs-emscripten/blob/v0.32.0/LICENSE)。 |
| QuickJS C 引擎、Unicode 数据 | `@jitl/quickjs-singlefile-cjs-release-sync` 把 Bellard QuickJS 2025-09-13+f1139494 编译为 WebAssembly 后嵌入 JS 文件。QuickJS 采用 MIT，Unicode 17.0 数据随表一并署名。见 [QuickJS 附加声明](upstream/quickjs.txt)。 |
| Emscripten 5.0.1 运行代码 | Emscripten 提供 MIT 或 NCSA 选择。另附 musl、LLVM compiler-rt 和 dlmalloc 的声明。见 [Emscripten 附加声明](upstream/emscripten.txt)。 |
| Vite 注入的加载代码 | Vite 7.3.1 采用 MIT。汇总文件保留该 npm 包的完整许可证和第三方声明。见 [Vite 许可证](https://github.com/vitejs/vite/blob/v7.3.1/LICENSE)。 |

QuickJS 的具体源码版本来自 npm 包内的构建说明。Emscripten 版本来自该发布提交的构建脚本，C 源文件列表来自同一提交的构建模板。npm 附带的 QuickJS 许可证保留了早期年份，附加声明补充实际参与编译的 C 源文件和头文件中的版权年份。[QuickJS 版本说明](https://www.npmjs.com/package/@jitl/quickjs-singlefile-cjs-release-sync/v/0.32.0) · [构建脚本](https://github.com/justjake/quickjs-emscripten/blob/df4efb9ef2cb25c417ecb57986da462d11b244ed/scripts/prepareVariants.ts) · [构建模板](https://github.com/justjake/quickjs-emscripten/blob/df4efb9ef2cb25c417ecb57986da462d11b244ed/templates/Variant.mk)

## 更新声明

```sh
npm ci --include=dev
node scripts/license-notices.mjs
node scripts/license-notices.mjs --check
```

升级 Phaser 或 QuickJS 构建模块时，按新版本的包和构建源码核对 `upstream/` 下对应的声明，再更新脚本记录的版本。打包时使用 `node scripts/license-notices.mjs --stdout`，将输出保存为包内的 `THIRD_PARTY_NOTICES.txt`，并随附项目的许可证和素材归属说明。
