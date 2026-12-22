# 《玩到一半，再做下一关》录制手记

[项目首页](../../README.md) · [设计思路](design.md) · [实现与扩展](implementation.md) · [两次实测](measurements.md) · [English](en.md) · [下载字幕](#字幕和旧版短片)

> 我爸说，修好最后一盏灯就回家。你看，那盏灯都亮了。
>
> ——巡线员阿蓝，永夜高架

听见这句话，我们改了一次主意。游戏原本建议去听演出，我们想自己弹一曲，给她爸爸听。**写下愿望时，我们连他坐在哪辆车上都还没弄清。**

| 下载视频 | 适合看什么 |
| --- | --- |
| [横版正片 · 3:53](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-story-zh.mp4) | 前 18 秒看懂流式开发，接着看三站旧稿复玩、码头的两条船，以及改道后的小院。想自己猜一次，播到 **2:32** 先暂停。 |
| [竖版故事 · 1:15](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-courtyard-zh.mp4) | 只跟着阿蓝和修灯人，看一句临时起意怎样变成下一站。 |
| [改道原速录屏 · 1:36](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-detour-uncut.mp4) | 同一段画面和游戏原声，保留界面。可以从建议、改写、确认，一直看到问路进小院和第一次领奏。 |
| [五站全程原速录屏 · 5:58](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-five-stops-uncut.mp4) | 从木桥村一路到小院。2:28 翻手记，3:30 进小院，4:25 再听领奏，5:17 听修灯人怎么说。 |
| [两次改道并排看 · 1:15](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-two-detours-zh.mp4) | 把两局确认去向的时刻对齐，看左边从码头去高架、右边从高架去小院。[游戏事件和等待时间](measurements.md)可单独复算。 |

两段原速录像来自同一次 v0.13.0 录制，短的截自长的 **2:18 至 3:54**。游戏用键鼠脚本操作。播放器支持章节时可以直接跳转。全程版 3:55 左右，脚本读谱时遇到一个额外的符号，停了约半分钟才继续。那时已经到了第五站。

## 先看第五站怎么来的

![从听演出改成自己弹，继续找车，向阿蓝问路，再到小院回奏。](moments.gif)

把下面的时间对着[改道原速录屏](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-detour-uncut.mp4)看。交稿和审读发生在后台，时间来自本次作者通道的记录。片中用时间标记把它们和玩家画面放在一起。

| 录像位置 | 屏幕里和屏幕外 |
| ---: | --- |
| 0:02 | 磁轨闸门的路条建议「去露天乐台，安静听完一场演出，不要战斗」。 |
| 0:10 | 翻开手记，改写成「下一站想去小院弹五弦琴，弹给阿蓝的爸爸。他修了一夜的灯。」 |
| 0:16 | 按下「请先准备路引」。约半秒后，当前聊天领到这次写作任务。 |
| 0:31 | 游戏收到[小院交稿](encore.json)。玩家还在高架上试暗号。 |
| 0:44 | 聊天交回审读意见。夜班车还没放行。 |
| 0:51 | 玩家选车，随后把暗号留给阿蓝。 |
| 1:07 | 回去找阿蓝，出现「熄灯以后的小院小道」。 |
| 1:12 | 进入小院。问过柳弦，走到五弦琴旁。 |

**这次从确认改道到收到稿件约 15 秒，到实际走进小院约 56 秒。** 中间也有我们自己解题、走路和对话的时间。两个数都不能当成其他玩家的等待时间。

在[这份交稿](encore.json)里，`playbook` 选了游戏原有的五弦回奏玩法。游戏生成曲子、判断按键对不对。作者写了柳弦怎么开口、演完后能做什么，以及选择会带来谁。玩家亲手按下 **5、4、1、3、1**，再决定今晚的演出怎么收场。

<details>
<summary>看看另一种选法，含片尾情节</summary>

| 弹完以后 | 这次的结果 |
| --- | --- |
| 请他来前排坐 | 修灯人出现在长凳边。他说「我在梯子上唱了二十年。今天头一回，坐在底下听。」 |
| 开窗轻轻弹 | 他留在巷子里。柳弦说「我把窗子留了条缝。你弹到最后，巷子里有人跟着哼呢。」 |

实录选了第一条。第二条来自同一份交稿，由下方的本机实验核对。

</details>

## 片头三站是怎么拍的

横版 **0:18 至 1:04** 用的是开发期「一只热面包」路线的复玩画面。下面是那次写下的原话。

**退潮面包房**

> 我想去潮水退尽才开炉的海边面包房，跟师傅学烤一只像故乡的面包。我想自己挑馅、看火，再送给那个总是不肯上岸的老水手。

**珊瑚城的最后一盏灯**

> 老柯不肯上岸，我想搭他的船，到退潮才露出来的珊瑚城。听说城里有一户还亮着灯，我想自己避开巡夜的巨蟹，敲开那扇门。

**北雪湾海豹戏团**

> 阿汐，我想给你带点新鲜的。听说北边的雪地里有个只演给海豹看的露天戏团，我想混进后台，跟海豹排一次双人滑冰。

当时的 AI 根据这些愿望写了剧情和选择。配馅、看火、换边滑冰等动作由开发者后来补上。珊瑚城的原稿还遇到过石块样式和架桥前能否到达的问题，停下来修过两次。正片把这段经历剪在一起，展示的是玩法和人物怎样接续。

## 玩家在码头，作者在高架

横版 **1:10** 起，玩家翻开《河岸行记》，写下「去永夜霓虹高架，用暗号认出载着修灯人的夜班车，不要战斗」。确定下一站后，仍然可以去和乘客约暗号、跑到港灯下传信。

这是较早的另一次 v0.13.0 录制。前三站沿用旧稿，第四站《末班灯》在这次游玩中续写。下表从玩家按下「请先准备路引」算起。上面那段五站全程录像则复用了这份第四站交稿，在高架上才开始写第五站。

| 过了多久 | 当时发生的事 |
| ---: | --- |
| 0 秒 | 玩家在回潮码头确认了上面的愿望。 |
| 约 0.6 秒 | 当前聊天领到写作任务。 |
| 约 10 秒 | 交回《永夜高架 · 末班灯》。玩家还在和等船的乘客约三拍。 |
| 约 20 秒 | 聊天交回审读意见。玩家仍在码头，准备借港灯传信。 |
| 约 51 秒 | 码头的事情已经办完，这一章留下了相认的结果。 |
| 约 57 秒 | 在旧栈桥问路，选项里已经有了「前往永夜高架 · 末班灯」。 |
| 约 59 秒 | 玩家到达高架城。 |

这些数值只说明这一次问路时已经有路可走。收稿、审读、通过游戏检查和真正进入新地图是四件事。写稿和审读由同一个聊天接手，不能据此估算其他模型的耗时、成本或独立审稿质量。准备较慢时，玩家可以查看进度、继续探索，或者另选去处。

[技术计时](measurements.md)从游戏记下意图算到地图可达、实际进入。这里按录制时的按键、回包和到站画面标记，画面比内部的进入事件稍晚。

## 谁决定了什么

**玩家**定方向和底线，也亲自决定做什么。片里的三拍「短、长、长」由玩家约定，试拍不会把暗号传出去。

**作者**拿到玩家的原话和这类玩法允许的选项，交回[地点、台词和规则选择](take.json)。这次选了高架夜景、只学第一遍的录音广告牌、热源查验，以及在发信台撤回误放。阿蓝在等谁、为什么等，就是这次的故事。

**游戏**提供像素场景、物件、动作、判定和存档。它检查交稿有没有引用玩家原话，拒绝在台词里泄露左右答案，并根据实际发信顺序计算谁听到了什么。新地图接上后，玩家仍然可以留在原地。

《末班灯》里的高架、车和三拍规则都随 v0.13.0 提供。用现成部件，作者可以把码头的难题改成另一道能亲手验证的题。新画风或新操作仍需要有人扩展游戏。

## 把同一局再玩一次

想自己操作游戏，可以跟着[本机样例](../../REVIEW-013.md)走。想直接看不同选择怎样改变结果，可以在仓库根目录用 Node.js 22.12 或更高版本执行下面两行。已安装开发依赖时可跳过第一行。回放不启动服务、不读玩家存档，也不调用模型。

~~~sh
npm ci --include=dev
node --import tsx --test --test-reporter=spec tests/streaming-demo.test.mjs tests/streaming-binding.test.mjs tests/streaming-timing.test.mjs
~~~

[回放测试](../../tests/streaming-demo.test.mjs)用[这次的四份交稿和动作顺序](take.json)，调用游戏自己的交稿解析和玩法判定。演示用简化的本地请求和固定地区标识，把上一站的结果传给下一站。它检查四次结算、总闸的另一条路、广告牌的两种记忆规则，以及故意泄露答案的交稿会不会被拒绝。

另一个测试把[第五站交稿、地图种子和按键](encore.json)交给游戏的解析器和[五弦琴判定](../../src/contracts/field-trial.ts)，验证弹错、少弹和弹对的结果，再检查两种选择各自带来的角色和回应。它检查的是关卡数据，不会代替玩家走到长凳边。

| 地点 | 玩家做了什么 | 游戏记下的结果 |
| --- | --- | --- |
| 记忆城 | 落下总闸，把电留给末班车 | `rail` |
| 行李房 | 咨询司机，扳道岔，把车送进接货闸 | `transferred` |
| 回潮码头 | 两边回拍相同，请司机帮忙试绳，接来亲人 | `kin` |
| 永夜高架 | 先发假拍，再广播真拍。放行后把约定留给阿蓝 | `private-call` |

把总闸拨向另一边，电就留给了诊所。游戏把行李房从推车换成了核验凭据。**在码头出现司机的直接条件是已经推车交接**，单在记忆城试接列车还不算数。

### 只改一条规则

![同样先发短短长，再发短长长。广告牌记第一遍时能分出两辆车，记最后一遍时需要另查热源。](compare.gif)

测试复制高架城的稿子，保持地点、私约和发信动作不变，只改 `signal.copy`。

| 广告牌学哪一次 | 左车回应 | 右车回应 | 闸门 |
| --- | --- | --- | --- |
| 第一遍 `first` | 短短长 | 短长长 | 两边不同，可以选择放行。 |
| 最后一遍 `latest` | 短长长 | 短长长 | 不能直接开闸。检查热源后才有证据。 |

换一局时，载人的车可能在另一边。下次可以用同一个办法，先弄清谁能听见哪一拍，再想怎样让模仿者露馅。

## 复用这套做法

[设计篇](design.md)解释为什么要让玩家在落闸前决定下一站。[实现篇](implementation.md)追踪同一份行李房交稿如何接上两种结算。上面的命令也会运行[两路预检与接入](../../tests/streaming-binding.test.mjs)和[通路计时对照](../../tests/streaming-timing.test.mjs)。

| 设计问题 | 本项目的实现 |
| --- | --- |
| 把下一站绑在这次选择上，避免改道后误接旧稿 | [选择与版本](../../src/server/upcoming-plans.mjs) · [旅程调度](../../src/server/journeys.mjs) |
| 让玩家正在用的聊天领取写稿和审读任务 | [运行说明](../../PLAY.md#由当前聊天写稿) · [聊天通道](../../src/server/host-author.mjs) |
| 规定作者能改哪些字段，检查规则与愿望是否相符 | [信号约束](../../src/contracts/signal.ts) · [交稿解析](../../src/server/signal-author.mjs) |
| 根据已经发生的结果接入后续玩法 | [场景与分支](../../src/server/field-author.mjs) · [动作重放](../../src/world/field.ts) |
| 让逻辑、线索画面和声音使用同一份状态 | [判定](../../src/world/signal.ts) · [画面](../../src/client/signal-art.ts) · [声音](../../src/client/audio.ts) |
| 让同一种操作承接玩家临时写下的新心愿 | [五弦琴等玩法与后续选择](../../src/server/playbooks.mjs) · [输入与判定](../../src/contracts/field-trial.ts) |

## 字幕和旧版短片

新版横竖片都带简体中文字幕。两段原速录屏可以另加旁注，看玩家操作和后台交稿怎样交错。打开下方的字幕文件，点 GitHub 文件栏的下载按钮，再把文件拖进播放器。支持 ASS 的播放器会把旁注放在画面上方，用金色标出后台记录。

| 版本 | 中文 | English |
| --- | --- | --- |
| 横版正片 | [简体中文 SRT](subtitles/feature.zh-Hans.srt) | [SRT](subtitles/feature.en.srt) · [ASS](subtitles/feature.en.ass) |
| 竖版故事 | [简体中文 SRT](subtitles/portrait.zh-Hans.srt) | [SRT](subtitles/portrait.en.srt) · [ASS](subtitles/portrait.en.ass) |
| 改道原速录屏 | [时间旁注 ASS](subtitles/direct.zh-Hans.ass) · [SRT](subtitles/direct.zh-Hans.srt) | — |
| 五站全程原速录屏 | [时间旁注 ASS](subtitles/entire.zh-Hans.ass) · [SRT](subtitles/entire.zh-Hans.srt) | — |

只想玩声音谜题，可以看旧版《下一站，换你来写》。[横版 1:54](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-film-zh.mp4) · [竖版 1:00](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-short-zh.mp4) · [横版中文 SRT](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-film-zh.srt) · [竖版中文 SRT](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-short-zh.srt)

## 录制与署名

两次 [v0.13.0](https://github.com/SHIN09-git/riverside-journal-community/releases/tag/v0.13.0) 试玩都在独立的本机环境运行。录制时由当前 Codex 聊天接取写稿、审读任务，再通过游戏的作者通道交回。第四站交稿见 [take.json](take.json)，第五站见 [encore.json](encore.json)。离线材料用演示标识替代了会话和存档信息。正片和竖版包含剪辑、调速、局部放大和字幕说明。片头分屏展示的是下一站完成后的画面。两段原速录屏保留了游戏界面和原声，做了音量调整并加上章节。

三拍图示与音效按游戏的长短拍和左右声道制作。小院的五个音取自实机录音。角色台词来自交稿，旁白、阿蓝和她父亲的声音由 Gemini Studio TTS 为影片合成。宣传插画由 OpenAI 图像模型生成。影片配乐《末班灯》及五音变奏为本片编写，使用 [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) 和 [VCSL](https://github.com/sgossner/VCSL) 的 CC0 采样。书页等音效来自 [Chequered Ink](https://ci.itch.io/400-sounds-pack)。片中文字使用思源宋体、Noto Sans SC 等字体。游戏美术、音效和字体详见[素材署名与使用条件](../玩家包素材署名.txt)。
