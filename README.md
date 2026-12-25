<div align="center">

# TransparentCalendar · 透明日历

**日历在桌面，安排在眼前。**

Windows 透明悬浮日历，让本地安排、Outlook 日历、ICS 订阅和 Todoist 任务在一处呈现。

[简体中文](README.md) · [English](README.en.md)

<img src="docs/media/badges.svg" alt="Windows x64 · Local first · MIT" width="300" height="28">

**[下载最新版本](https://github.com/TuSiV/TransparentCalendar/releases/latest)** · [快速开始](#快速开始) · [反馈问题](https://github.com/TuSiV/TransparentCalendar/issues)

<img src="docs/media/hero.png" alt="TransparentCalendar：透明日历、当天日程与待办任务的界面预览" width="100%">

<sub>应用界面渲染预览，使用示例数据与合成背景；非 Windows 实机桌面截图。</sub>

</div>

## 桌面留给你，安排交给日历

| 看得清，也透得过 | 大小与布局由你决定 |
| :--- | :--- |
| 背景不透明度 **0%—100%**，文字和按钮保持清晰。 | 拖动四边或四角缩放，宽窗口自动切换为左右布局。 |
| **月／周视图**切换，快速查看当天日程与任务。 | 两种视图分别记住位置与尺寸，重启后恢复。 |
| 支持**深色、浅色、跟随系统**，可调整字号与强调色。 | 本地日程、多个 Outlook 日历、ICS 订阅及 Todoist 任务同时显示。 |

无需登录，即可管理本地日程与任务。需要工作日历或跨设备任务时，再连接外部来源。

## 下载与安装

| 版本 | 适合谁 | 下载 |
| :--- | :--- | :--- |
| **安装版** | 日常长期使用，按向导选择安装位置 | [打开最新发布页，下载 Setup 安装包](https://github.com/TuSiV/TransparentCalendar/releases/latest) |
| **便携版** | 希望免安装直接运行 | [下载 TransparentCalendar.exe](https://github.com/TuSiV/TransparentCalendar/releases/latest/download/TransparentCalendar.exe) |
| **校验文件** | 核对下载文件的 SHA-256 | [SHA256SUMS.txt](https://github.com/TuSiV/TransparentCalendar/releases/latest/download/SHA256SUMS.txt) |

当前提供 **Windows x64** 安装包。本文档按源码描述功能；最新发布包不一定包含尚未发布的源码更改。关闭或隐藏日历后，可从系统托盘重新打开。

## 快速开始

1. **放到合适的位置。** 拖动顶部空白处移动窗口，拖动边缘调整大小。
2. **添加今天的安排。** 选中日期，点击日程或任务区域的 `+`，在独立弹窗中填写；点击已有记录打开详情，本地记录与已连接的 Todoist 任务可直接编辑。
3. **调成舒服的样子。** 点击齿轮进入独立设置中心，选择主题、字号与背景不透明度。

| 常用操作 | 入口 |
| :--- | :--- |
| 月／周切换、回到今天 | 顶部的「周／月」与「今」 |
| 完成任务、展开已完成任务 | 任务圆圈、任务区域的勾选按钮 |
| 恢复已完成的本地任务或本应用记录的普通 Todoist 已完成任务 | 展开后，再次点击任务圆圈 |
| 置顶、手动同步、开机启动 | 设置中心或系统托盘菜单 |
| 鼠标穿透后恢复交互 | 托盘关闭穿透，或按 **Ctrl + Alt + C** |

开启鼠标穿透后，**空白区域穿透到桌面，日期、添加按钮、日程、任务、编辑面板和缩放边缘仍可操作**。无需关闭穿透即可切换日期或添加安排。恢复交互快捷键可修改；设置窗口始终可以正常操作。

新增、详情和编辑使用独立的不透明窗口，可调整大小，不受主日历透明度与穿透设置影响。保存后自动刷新日历并关闭弹窗；关闭有未保存修改的窗口时，可选择保存、放弃或取消。支持 **Ctrl + S** 保存、**Esc** 关闭；外部日历保持只读；Todoist 任务支持编辑标题、备注与截止日期，循环规则请在 Todoist 中管理。

## 日历与任务接入

| 来源 | 查看 | 新增／编辑 | 接入方式 |
| :--- | :---: | :--- | :--- |
| **本地日程与任务** | ✓ | 新增、详情、编辑、删除；任务可完成与恢复 | 直接使用，无需账户 |
| **Outlook / Microsoft 365 日历** | ✓ | 只读，可查看详情及打开原日历链接 | Microsoft 授权，需自有 Client ID |
| **ICS / webcal 订阅** | ✓ | 只读 | 订阅地址＋实际连接测试 |
| **Todoist** | ✓ | 新增、详情、编辑、完成；恢复本应用记录的普通已完成任务 | 个人 API Token，选择一个项目 |

多个 Microsoft 账户、账户下的多个日历及多个 ICS 订阅可以同时显示。每个日历均可独立设置颜色、显示状态和更新开关。

Google 原生授权、iCloud CalDAV、外部日历写入和原生毛玻璃尚未提供。需要清楚看见下方桌面内容时，使用透明背景模式。

<details>
<summary><strong>添加 ICS 订阅：无需配置 Microsoft 应用</strong></summary>

1. 从日历提供方获取 **ICS 或 webcal 订阅地址**。
2. 打开 **设置 → 日历账户 → ICS 订阅**。
3. 填写名称、地址与颜色，点击 **测试连接**。
4. 测试成功后添加；未来 90 天内没有日程的有效订阅也可添加。

订阅地址默认遮罩显示。移除订阅会清理该来源缓存，保留本地记录。

</details>

<details>
<summary><strong>连接 Outlook / Microsoft 365：Client ID 与授权说明</strong></summary>

项目目前未配置内置 Azure 应用身份，需要使用自己的公共客户端 Client ID；应用须允许设备代码登录，并符合所在租户的授权策略。

1. 在 **设置 → 日历账户 → Microsoft 接入配置** 中填写 Client ID。
2. 点击 **连接 Microsoft**，在 Microsoft 授权页面输入设备代码。
3. 授权后选择要显示的日历；连接另一个账户时重复该流程。
4. 在已连接账户下点击 **选择日历**，继续添加该账户的其他日历。

请求权限包括 `User.Read`、`Calendars.Read` 和 `offline_access`，不再请求 Microsoft 任务权限。更换 Client ID 前，先断开原 Microsoft 账户。

</details>

<details>
<summary><strong>连接 Todoist：项目与任务同步</strong></summary>

1. 在 Todoist 网页端打开 **设置 → 集成 → 开发者**，复制个人 API Token（[官方获取指引](https://www.todoist.com/help/todoist/integrations/find-your-api-token-Jpzx9IIlB)）。
2. 打开本应用的 **设置 → 日程与任务**，在 Todoist 接入区域粘贴 Token 并连接。
3. 从项目列表选择要同步的项目（包括收件箱）。启用 Todoist 任务显示；如希望通过日历新建的任务直接保存到所选项目，可设置新建任务保存到 Todoist，否则保存在本地。

接入基于 [Todoist API v1](https://developer.todoist.com/api/v1/)，与 Microsoft 账户无关。当前仅同步所选项目的活动任务：有截止日期的任务按日期显示，无截止日期的任务在任务区域单独标识，不生成虚假的日历日期标记。

普通任务可新增、编辑标题、备注、截止日期并完成；由本应用记录的普通已完成任务可恢复。不提供 Todoist 全量历史或远程删除功能。编辑其他字段时保留已有的精确截止时间和循环规则；如需设置或调整循环规则，请在 Todoist 中操作。完成循环任务时，Todoist 会按规则计算下一次到期日，而非将循环任务标记为永久完成。

个人 API Token 可访问你的 Todoist 账户，应像密码一样保管。应用使用 Electron 的系统凭据保护（safeStorage）加密保存 Token，不会把 Token 写入普通设置文件；如果系统无法提供安全加密（包括 Linux 的 basic_text 后端），则拒绝保存。不要将令牌或应用数据目录分享给他人。断开连接只清除本地接入信息，不删除远端任务。

</details>

<details>
<summary><strong>设置中心预览</strong></summary>

外观、日历账户、日程与任务、窗口行为、关于，分别管理。

<img src="docs/media/settings.png" alt="深色外观设置：主题、背景模式、不透明度、强调色与字号" width="760">

<img src="docs/media/accounts.png" alt="浅色日历账户页面：ICS 订阅、Microsoft 接入与同步控制" width="760">

以上均为历史版本的界面渲染预览，使用示例数据，尚未展示新增的 Todoist 接入区域。

</details>

## 同步、离线与数据

| 设置或状态 | 实际行为 |
| :--- | :--- |
| **隐藏日历** | 主界面不显示，仍按设置更新 |
| **暂停来源更新** | 保留缓存，停止获取该来源的新数据 |
| **关闭自动同步** | 读取已有范围缓存；手动刷新可更新未暂停来源 |
| **部分来源失败** | 其他来源继续；失败来源保留相同时间范围的缓存 |
| **自动同步间隔** | 可选 5、10、15、30、60 分钟 |

日历缓存按来源和时间范围保存；离线时，未曾成功获取的时间范围可能没有内容。ICS 实际更新速度还取决于提供方。Todoist 获取失败时保留所选项目上次成功同步的任务，并显示失败状态。恢复网络后可手动刷新重试；远程新增或修改需要在线完成，不会在离线时伪造成功。

本地记录、设置、日历及 Todoist 缓存、加密的 Todoist Token 和 Microsoft 登录缓存保存在应用用户数据目录。**ICS 地址可能包含访问密钥**，分享配置文件前请移除地址。来源错误提示不会回显订阅地址或令牌。

升级会迁移旧版 ICS 与外观配置，保留本地日程和任务。旧版整体透明度会换算为背景不透明度。原 Microsoft To Do 接入已移除：原来选择保存到 To Do 的新建任务设置回退到本地，不自动导入、导出或删除 Microsoft To Do 上的任何任务，也不影响已接入的 Outlook 日历和 ICS 订阅。

## 开发

基于 Electron、HTML / CSS / JavaScript、Microsoft Graph、Todoist API v1 和 ical.js。

```sh
npm ci
npm start
```

<details>
<summary><strong>测试与 Windows 打包</strong></summary>

```sh
npm test
npm run test:electron
npm run dist -- --publish never
```

`test:electron` 检查真实 Electron 窗口、preload IPC、数据持久化与 Windows 开机启动。Windows CI 还会构建安装版和便携版。模拟 API 的浏览器界面检查不替代真实 Microsoft 账户授权、Todoist 账户接入与读写验证或 Windows 桌面合成、DPI 的实机验收。

发布流程位于 [release.yml](.github/workflows/release.yml)，验证流程位于 [validate.yml](.github/workflows/validate.yml)。

</details>

---

[MIT License](LICENSE) · [TuSiV](https://github.com/TuSiV) · [发布记录](https://github.com/TuSiV/TransparentCalendar/releases)
