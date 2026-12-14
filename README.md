<h1 align="center">桌宠观察</h1>

<p align="center">
  让 <a href="https://github.com/PC2005-cloud/dsh-pet">dsh-pet</a> 看一眼你选的窗口，陪你看视频、写代码，偶尔在气泡里接上一句。
</p>

<p align="center">
  <a href="#快速开始">安装</a> ·
  <a href="#怎么陪看">陪看</a> ·
  <a href="#桌宠人格">人格</a> ·
  <a href="#图片与隐私">隐私</a> ·
  <a href="#常见问题">常见问题</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/preview-dark.jpg">
    <img src="docs/images/preview-light.jpg" width="660" alt="桌宠观察正在本机预览「海风来信」示例窗口，底部可核对图片接收方、查看陪看间隔，或点击看一下和开始陪看">
  </picture>
</p>

<p align="center">
  <strong>选窗只在本机预览。</strong>「看一下」发送当前快照。陪看时，画面明显变化且达到间隔才自动发图。
</p>

## 快速开始

适用于 **Windows x64** 上的 DeepSeek Harness（DSH）桌面版。先安装 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 并启动一次桌面模式，准备好 Electron 环境。

**完全退出 DSH 桌面版**，在能运行 `dsh` 的 PowerShell 中执行以下命令，从 [npm](https://www.npmjs.com/package/dsh-pet-eyes/v/0.3.0) 安装或更新到 `0.3.0`。

```powershell
dsh plugin --profile desktop add dsh-pet-eyes@0.3.0
```

<details>
<summary>从 GitHub 下载安装包，或查看已验证的环境</summary>

从 [v0.3.0 预发布版](https://github.com/W5U7/dsh-pet-eye/releases/tag/v0.3.0) 下载 [dsh-pet-eyes-0.3.0.tgz](https://github.com/W5U7/dsh-pet-eye/releases/download/v0.3.0/dsh-pet-eyes-0.3.0.tgz)。无需解压，退出 DSH 后在下载目录打开 PowerShell。

```powershell
$packagePath = (Resolve-Path './dsh-pet-eyes-0.3.0.tgz').Path
dsh plugin --profile desktop add "$packagePath"
```

已验证的组合为 Windows 10 22H2（19045）、DSH 桌面版 `0.2.1-rc.5` 和 `dsh-pet` `0.4.9`。其他安装方式见 [DSH 打包与安装文档](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish)。

</details>

### 第一次让桌宠看一眼

1. 重新打开 DSH，在 **设置 → 桌宠观察** 中打开「启用桌宠观察」，确认[视觉模型](#图片与隐私)。
2. 点 **打开观察窗 → 选择窗口**，按标题搜索，按回车选中。先挑一个没有私人信息的窗口试试。
3. 看一眼快照和左下角的接收域名。确认后点 **看一下**，桌宠会在气泡里回应。想换成最新画面，先按 `Ctrl+R` 刷新。

以后选窗、切换人格、调间隔和录制快捷键都在观察窗里完成。

## 怎么陪看

| 你想做什么 | 在观察窗里操作 | 什么时候发图 |
| --- | --- | --- |
| 只看这一帧 | 选择窗口 → 看一下 | 点击时发送预览中的 1 张快照，不会重新截图 |
| 陪你看一段视频 | 选择窗口 → 开始陪看，然后切回视频 | 视频窗口在前台时才会自动发图，切走就暂停 |
| 边写代码边看网页 | 跟随前台 → 勾选编辑器和浏览器 → 开始跟随 | 只跟随勾选的前台窗口，切到其他窗口会暂停 |

**第一帧只在本机比对。** 陪看时，只有画面明显变化且达到最短间隔才会发图。默认间隔为 **1 分钟**。例如，视频一直暂停在同一帧，过一分钟也不会再发一张。

| 选择窗口或跟随前台 | 只跟随勾选的两个窗口 |
| :---: | :---: |
| [![观察窗首页，桌宠下方有选择窗口和跟随前台两个入口](docs/images/home.png)](docs/images/home.png) | [![跟随前台的确认页，已勾选浏览器和编辑器，便笺未勾选](docs/images/follow.png)](docs/images/follow.png) |

图中使用本地示例窗口，首页角色图来自 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet)。点击图片可查看大图。

### 跟随前台

点击窗口或用 `Alt+Tab` 切换，停留 **1.2 秒** 后开始观察。仅仅把鼠标移到另一个窗口上，目标不会变。切窗时会取消上一轮分析，重新取首帧，不会把两个窗口的截图拼成前后对比。

默认范围是「仅勾选的窗口」，只在本次跟随期间有效。选择「全部可用窗口」会把**之后新开的窗口**也纳入范围。插件会跳过自身和部分系统窗口，但无法识别所有敏感内容。

> **观察范围是整个窗口。** 同一个浏览器窗口里切换标签页，也会改变桌宠看到的内容。只想分享一篇文章时，可以把它拖到独立窗口，检查工具栏和侧栏后，只勾选这个窗口。

### 调整间隔和对比方式

点击观察窗底部的间隔，或打开 **齿轮 → 陪看偏好**。

- **最短间隔**可选 10 秒，或 1、2、5、10、20、30 分钟。跟随前台使用全局默认值，本次跟随的所有窗口共用一个间隔。
- **对比前后画面**默认关闭。开启后，陪看会在同一次请求中发送变化前后的 2 张图。自定义模型需要支持一次接收多张图。「看一下」始终只发 1 张。
- **当前窗口**的改动只对本次固定选窗有效。换窗或关闭观察窗后恢复全局默认值。也可以点「沿用默认」再点「应用」。

<details>
<summary>换窗、暂停、收进托盘和快捷键</summary>

- 固定选窗后，也可以从桌宠右键菜单的「更多 → 开始观察」启动陪看。
- 点击左上角的窗口名称可更换窗口或清除选择。更换窗口会结束原来的陪看。跟随期间想手动发图，先切回「固定窗口」并选窗。
- 自动暂停后，切回目标窗口就会继续。手动点「暂停」后，需要点「继续」。固定窗口暂停期间仍能手动「看一下」。
- 点「停止」、关闭观察窗或关闭总开关会结束陪看。点「×」后选择「收进托盘」会保留陪看，单击托盘图标可以恢复窗口，右键可控制陪看。
- 选窗时用方向键移动、回车确认。最近选过的窗口只在本次打开观察窗期间优先显示。
- 双击画面切换原始大小和适应窗口。将鼠标停在快照时间上，可以查看截图时间和尺寸。
- 在观察窗按 `Ctrl+,` 打开设置菜单。进入「全局快捷键」可录制打开观察窗、看一下、开始陪看、暂停或继续、停止。默认全部关闭。
- 用 `Ctrl` 或 `Alt` 搭配字母、数字或 `F1–F11`，可加 `Shift`。按退格键清除。若有冲突会保留原绑定。最小化或收进托盘后快捷键仍有效，关闭观察窗后释放。

</details>

## 桌宠人格

点观察窗右上角的性格名称，就能预览和切换人格，无需先选窗。乖巧、傲娇、黏人、慵懒、调皮，是同一位 Q 版蓝发小女仆的五种性格。

一起看美食视频时，可以在面板里对比这两句口吻示例。

- **黏人**　「主人，第一口分我好不好？」
- **慵懒**　「唔……看饿了。」

<p align="center">
  <a href="docs/images/personas.png"><img src="docs/images/personas.png" width="580" alt="桌宠人格面板，当前使用乖巧，正在预览傲娇的口吻和设定"></a>
</p>

预览人格时不会额外截图或调用模型。点 **启用人格** 才会切换。也可以点「新建人格」或「复制并编辑」，写下你想让它说话的方式。

> 你是坐在我旁边一起写代码的同桌。测试通过了就跟我一起高兴一下，报错时先陪我看看是哪一行，别急着给建议。

自建人格可以填写称呼和口吻示例，气泡上限可选 18、32 或 48 字。点「保存并启用」后，从下一次看图开始生效。普通聊天和桌宠外观不受影响。

<details>
<summary>人格保存、删除和旧版本升级</summary>

当前 DSH 配置会记住你的选择和自建人格。自建人格可以编辑或删除，删除正在使用的人格后会恢复默认的「乖巧」。

从 dev.5 升级时，「桌角伙伴」「晚风」「专注助手」会切换为「乖巧」，「吐槽搭子」对应「调皮」。已有自建人格保留原来的设定。

</details>

## 图片与隐私

**发送前**，点击观察窗左下角的接收域名，或打开 **齿轮 → 图片与隐私**，核对模型、观察范围和发送规则。要更换模型，请到 **DSH 设置 → 桌宠观察 → 视觉模型**。

- **默认 DeepSeek** 复用 DSH 的 DeepSeek 官方 API 凭据。模型为 `deepseek-flash`，请求发往 `https://api.deepseek.com/chat/completions`。
- **自定义模型** 需要填写支持图片的 OpenAI 兼容模型、完整的 `/chat/completions` 地址，以及服务商要求的 API 密钥。远程地址使用 HTTPS，本机回环地址也支持 HTTP。

插件通过 Windows `PrintWindow` 采集窗口，本机快照仅保存在内存中。发图时会附上**当前人格设定**，以及自建人格中填写的称呼和口吻示例。请勿在这些字段中填写敏感信息。人格名称和其他人格留在本机。

**发送后**，在「最近请求」里可以查看上次使用的图片、时间、处理状态和回复。启用对比时可切换查看两帧。即使请求失败或已取消，图片也可能已经发出。重新选窗或关闭观察窗会清除本机记录。停止陪看也会清除本次前后对比的记录。

<details>
<summary>查看图片接收方和发送规则的界面</summary>

<p align="center">
  <a href="docs/images/privacy.jpg"><img src="docs/images/privacy.jpg" width="580" alt="图片与隐私面板列出接收方 api.deepseek.com、模型 deepseek-flash、整个窗口的观察范围和发送规则"></a>
</p>

</details>

## 常见问题

<details>
<summary>为什么点「看一下」后，桌宠看到的是旧画面？</summary>

观察窗、全局快捷键和桌宠右键菜单里的「看一下」都会发送当前快照。先在观察窗按 `Ctrl+R` 或点刷新图标，确认新画面后再发送。右键菜单在未选窗时只会打开选择器，选好后需要再点一次「看一下」。

</details>

<details>
<summary>开始陪看后，为什么桌宠一直没说话？</summary>

先切回所选窗口，确认没有手动暂停。跟随前台时，检查窗口是否在勾选范围内。首帧只用于比对，等画面出现明显变化后，再查看「最近请求」是否有模型报错。

</details>

<details>
<summary>目标窗口最小化、快照失效或采集失败怎么办？</summary>

恢复窗口后重试。原窗口关闭或重新创建后需要重新选择。部分应用无法通过 `PrintWindow` 提供有效画面，可以换一个普通窗口测试。

</details>

<details>
<summary>换了模型，为什么陪看停了？</summary>

更换视觉模型或接口会停止陪看。插件会保留已选窗口并更新接收方。先刷新快照，核对新域名，再点「看一下」或重新开始陪看。

</details>

## 开发与排查

- [`src/`](src/) 包含 DSH 设置页、桌宠菜单、观察逻辑和模型请求。
- [`preview/`](preview/) 包含 Electron 观察窗、窗口选择器和托盘。
- [`native/`](native/) 包含 Windows 窗口状态检查、画面采集源码和编译脚本。

<details>
<summary>从源码构建、安装和运行测试</summary>

准备 Node.js、npm 和 Windows 的 .NET Framework C# 编译器。在仓库根目录打开 PowerShell。

```powershell
npm run build:windows
npm run check
npm test
npm pack
```

要直接加载本地源码，先完成上面的原生组件构建并退出 DSH，再从仓库根目录执行以下命令。

```powershell
$pluginPath = (Get-Location).Path
dsh plugin --profile desktop add "$pluginPath"
```

准备好桌宠的 Electron 运行环境后，可执行 `node test/preview-open.e2e.cjs`。测试使用独立配置和模拟窗口列表，覆盖单击打开、快照保护、人格切换、托盘恢复和显示失败后的重试。

</details>

通过 `GET /dsh-pet-eyes/health` 可检查插件是否找到目标桌宠。默认桌宠 ID 为 `main`，可在 Cordis 配置中修改 `petId`。接口见 [dsh-pet API](https://github.com/PC2005-cloud/dsh-pet/blob/main/API.md)。

## 许可

[MIT](LICENSE) · W5U7
