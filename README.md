# dsh-pet-eyes

DeepSeek Harness 桌宠的窗口观察扩展。选中一个窗口后，可以在本机预览、让桌宠「看一下」，或开启连续观察，让桌宠在画面有明显变化时说一句。

## 运行环境

适用于 Windows x64 上的 DSH 桌面版，需要先安装 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet)。当前开发与验证环境为 Windows 10 22H2（19045）、DSH 桌面版 `0.2.1-rc.5` 和 `dsh-pet` `0.4.9`。

## 安装

先启动一次 dsh-pet 的桌面模式，让它准备 Electron 运行环境。用下面的命令安装扩展时，先完全退出 DSH 桌面版，并确认终端里可以运行 `dsh`。

### 从源码安装

构建需要 Node.js、npm 和 Windows 的 .NET Framework C# 编译器。在本仓库根目录打开 PowerShell，编译窗口检查和采集组件后安装扩展。

```powershell
npm run build:windows
$pluginPath = (Get-Location).Path
dsh plugin --profile desktop add "$pluginPath"
```

### 从安装包安装

如果手上已有构建好的 `dsh-pet-eyes-0.1.0.tgz`，在安装包所在目录打开 PowerShell。

```powershell
$packagePath = (Resolve-Path './dsh-pet-eyes-0.1.0.tgz').Path
dsh plugin --profile desktop add "$packagePath"
```

安装后重新打开 DSH，设置页会出现「桌宠观察」。CLI 和 profile 的用法见 [DSH 打包与安装文档](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish)。

## 使用

1. 在「设置 → 桌宠观察」打开「启用桌宠观察」，再点「打开窗口预览」。
2. 从列表里选择一个窗口，点「预览」确认采集范围。窗口最小化时，先恢复窗口再试。窗口列表会自动更新，也可以点「刷新列表」立即更新。
3. 按需要选择一种观察方式。
   - **看一下**。右键桌宠，选择「更多 → 看一下」。分析成功后，桌宠会在原来的气泡里回复一句。模型超时或桌宠被占用时，预览窗会显示原因。
   - **连续观察**。在桌宠右键菜单选择「更多 → 开始观察」，然后切回所选窗口。预览窗里的「观察这个窗口」也可以启动观察。插件先在本机记下第一帧。画面有明显变化且达到请求间隔时，插件会把当前截图发给模型。分析成功后，桌宠会在气泡里简短描述画面。

连续观察的模型请求间隔可在「桌宠观察」中调整，默认 1 分钟，可选 1、2、5、10、20 或 30 分钟，快速测试时也可选 10 秒。这个间隔是两次自动模型请求之间的最短时间。

在同一个设置页开启「对比前后画面」后，连续观察会将所选窗口变化前后的两帧放进同一次模型请求，桌宠会挑一个看得清的变化说一句。此选项默认关闭，自定义模型需要支持单次请求接收多张图片。

通过桌宠右键菜单「更多」可查看「观察状态」，也可「停止观察」或「打开窗口预览」查看截图、切换目标。切到其他窗口时会暂停，切回所选窗口后继续。暂停期间，先前请求的迟到回复会被丢弃。点击预览窗右上角的「—」会最小化到任务栏。点击「×」后选择「最小化到托盘」，会将预览收进系统托盘，并保留所选窗口和本次观察。单击 Windows 右下角托盘的蓝鲸图标可恢复预览，右键可关闭预览并停止观察。点击「停止观察」、重新选窗、确认关闭预览或关闭总开关，都会结束这次观察。无边框采集失败会结束本次观察。观察总开关会保存在当前 DSH 配置中。

观察绑定到本次选中的窗口。原窗口关闭时，桌宠会停止观察，并提示重新选择。退出 DSH 时，「桌宠观察」窗口和托盘图标会一起关闭。重新打开 DSH 后，请重新选窗。

对 VS Code 和 VS Code Insiders，插件会识别标准窗口标题中的工作区名。比如 `README.md - StarChat - Visual Studio Code` 换成 `app.ts - StarChat - Visual Studio Code` 后仍可匹配 StarChat。同名工作区、无法辨认的自定义标题或未显示足够工作区信息的窗口需要手动确认。

预览窗里的「最近观察图片」显示最近一次发给模型的画面。开启对比时，这里显示变化后的那一帧。下方会显示最近回复和时间。重新选窗或关闭预览会清除这些记录，停止连续观察也会清除本次对比产生的记录。

## 截图发给谁

插件通过 Windows 的 PrintWindow 接口采集你选中的窗口，截图在本机只保存在内存里。部分应用可能无法提供有效截图，遇到这种情况会提示采集失败。「预览」只在本机显示一帧。手动点「看一下」时会发送所选窗口的一帧。连续观察遇到符合条件的变化时，通常发送一帧，开启「对比前后画面」后发送两帧。图片接收方标在预览窗里。

- **默认 DeepSeek**。复用 DSH 中的 DeepSeek 官方 API 凭据，请求 `https://api.deepseek.com/chat/completions`，模型为 `deepseek-flash`。
- **自定义模型**。在「视觉模型」中填写支持图片的 OpenAI 兼容模型和完整的 `/chat/completions` 地址。远程接口需要 HTTPS，本机回环地址也支持 HTTP。API 密钥按服务商要求填写。

更换模型接口或模型后，需要重新选择窗口。

## 目录结构

- `src/` 提供 DSH 设置页、桌宠菜单、观察逻辑和模型请求。
- `preview/` 包含 Electron 预览窗口、选窗界面和托盘。
- `native/` 包含检查 Windows 窗口状态与采集画面的源码和编译脚本。

## 开发与排查

在仓库根目录运行以下命令，编译 Windows 窗口检查和采集组件、检查脚本并生成安装包。

```powershell
npm run build:windows
npm run check
npm pack
```

`GET /dsh-pet-eyes/health` 可检查插件能否找到目标桌宠。默认桌宠 ID 为 `main`，可通过 Cordis 配置中的 `petId` 修改。桌宠接口见 [dsh-pet API](https://github.com/PC2005-cloud/dsh-pet/blob/main/API.md)。
