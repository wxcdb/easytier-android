# EasyTier Android

基于 [EasyTier](https://github.com/EasyTier/EasyTier) 2.7.1 定制的 Android 客户端，使用 Tauri 2 + Vue 3 + TypeScript + Rust 构建。

本版本重点重做了移动端界面与交互：采用 iOS 风格卡片布局、统一字号体系，并把网络配置、运行状态、转发设置、主题语言等完整功能收敛到「网络 / 转发 / 设置」三个底部标签页中，适合手机日常使用。

> 当前仓库为个人维护的 Android 定制版，包含移动端页面源码、Android 工程与构建配置。编译产物 APK 统一发布在 [Releases](https://github.com/wxcdb/easytier-android/releases) 页面，不提交到源码树。

---

## 下载安装

前往 [Releases](https://github.com/wxcdb/easytier-android/releases/latest) 下载对应架构的 APK：

| 文件 | 适用设备 | 大小 | MD5 |
| --- | --- | --- | --- |
| `EasyTier-2.7.1-android-arm64-v8a-release.apk` | 绝大多数 Android 真机（arm64-v8a） | 26,559,569 字节 | `1E5943159357F6E9DA9DB31EE199ADC0` |
| `EasyTier-2.7.1-android-x86_64-release.apk` | x86_64 模拟器 / 少数 x86 设备 | 30,131,278 字节 | `8579CE71BA0CF3C393130DD5182B1C98` |

- 应用包名：`com.kkrainbow.easytier`
- 最低系统：Android 7.0（API 24）
- 目标 SDK：Android 14（API 34）
- 两个 APK 均已使用 `zipalign` 对齐并签名，可直接安装。
- x86_64 版本已在模拟器完成界面与主要流程实测；arm64 版本完成构建与签名校验，建议在真机安装后按实际网络环境确认。

---

## 界面预览

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/home.png" width="240" alt="首页网络列表与运行拓扑卡" /><br />
      <sub>首页：运行状态卡、运行拓扑卡与网络列表</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/status.png" width="240" alt="网络运行状态页" /><br />
      <sub>状态页：拓扑、虚拟 IP、实时流量与节点信息</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/config.png" width="240" alt="网络配置编辑页" /><br />
      <sub>配置页：基础设置、初始节点、端口转发与高级选项</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/forward.png" width="240" alt="转发页通道总览" /><br />
      <sub>转发页：实例选择器、通道总览与分项开关</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/forward-editor.png" width="240" alt="转发设置底部编辑面板" /><br />
      <sub>转发设置：页内底部弹层直接编辑同一份配置</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/settings.png" width="240" alt="设置页" /><br />
      <sub>设置页：语言、主题、字号、配置服务器与日志</sub>
    </td>
    <td colspan="2" align="center">
      <sub>截图来自 x86_64 模拟器，使用测试网络与测试配置，仅用于展示界面布局与交互。</sub>
    </td>
  </tr>
</table>

---

## 功能说明

### 1. 网络

- 查看 EasyTier 核心服务运行状态、网络总数与运行中数量。
- 顶部运行拓扑卡展示当前运行网络的关键信息，点击进入运行状态页。
- 网络列表展示全部网络实例，包含运行状态胶囊、网络名称与实例 ID。
- 点击任意网络卡片统一进入配置编辑页，不再区分运行中或已停止。
- 右上角「+」按钮新建网络配置。

### 2. 网络运行状态页

- 拓扑卡片展示网络名称、本机虚拟 IP、运行状态、下行 / 上行速率与直连节点统计。
- 实时流量图表展示上下行速率变化。
- 显示传输协议、本地监听地址、NAT 类型、EasyTier 核心版本。
- 当前节点信息支持展开查看主机名、版本、网络 ID 等详情。
- 节点列表展示对端节点、延迟、直连 / 中继状态、丢包率、流量与 NAT 类型。
- 支持事件日志、VPN Portal 设备入口、禁用网络与删除网络。
- 顶部只保留返回按钮，不显示网络标题和编辑入口，避免与配置页职责重叠。

### 3. 网络配置编辑页

- 基础设置：虚拟 IPv4 地址与前缀、DHCP、网络名称、网络密码、安全模式、临时凭证。
- 初始节点：以列表底部弹层的形式增删改节点地址。
- 端口转发：在配置页内直接增删改规则，支持 `tcp` / `udp` 协议、监听地址与目标地址。
- 高级设置：Flags 开关、Host WireGuard、监听地址列表、隧道与路由、MTU、SOCKS5、映射监听、退出节点等。
- ACL 规则配置。
- 「编辑为文件」：直接查看 / 编辑 TOML 配置，并支持导入配置文件。
- 提供「运行网络」与「保存」操作；对运行中的实例保存修改时会覆盖重启生效。
- 支持删除网络。

### 4. 转发

- 顶部实例选择器为白底全宽圆角行，与下方卡片等宽，点击展开下拉菜单切换网络实例。
- 通道总览：圆环展示已开启通道数量，分项列出子网代理 CIDR、端口转发、出口节点状态。
- 三个通道分项支持直接开关：
  - 子网代理 CIDR
  - 端口转发
  - 出口节点
- 关闭已配置的子网代理或端口转发时弹出确认提示，确认后清空对应配置。
- 「编辑转发设置」在当前页面以底部弹层打开，直接编辑同一份网络配置，不再跳转到配置页：
  - 子网代理 CIDR chips 输入与删除
  - 端口转发规则列表与独立编辑子弹层
  - 出口节点开关与出口节点列表
- 保存时对运行中的实例调用覆盖重启，对未运行实例只保存配置；失败自动回滚界面状态。
- 提供 WireGuard 设备页面入口。

### 5. 设置

- 语言：简体中文 / English 即时切换。
- 主题：跟随系统 / 浅色 / 深色。
- 字号：小 / 标准 / 大。
- 配置服务器：查看连接状态、修改服务器地址并保存。
- 日志级别设置与日志相关入口。

---

## 本版本界面与交互改进

- **iOS 风格移动端界面**：统一卡片圆角、分组标题、分隔线、胶囊状态、开关与底部弹层，移除桌面端冗余信息。
- **统一字号体系**：移动端页面复用 rem 与公共 iOS 组件类，避免照搬参考页固定 px 导致字号偏大或窄屏裁切。
- **窄屏适配**：针对 320dp / 360dp 屏幕修正图例、副标题与卡片内容溢出问题。
- **长文本单行省略**：网络名称、主机名等长文本使用单行省略号截断，右侧状态胶囊固定不换行。
- **底部弹层自适应高度**：编辑转发设置等短内容弹层不再强制撑满屏幕，内容过长时在弹层内部滚动。
- **输入法避让**：底部编辑面板在输入法弹出时自动上移，避免输入框被遮挡。
- **页内直接编辑**：转发相关配置在转发页内用底部弹层完成修改，保存后即时生效并回写配置。
- **Android 返回键适配**：系统返回键与页面内返回按钮行为一致。
- **精简 Android 前端入口**：Android 构建只打包移动端界面，不引入桌面端路由与重型主题依赖，减小安装包体积。

---

## 技术栈与项目结构

- **壳与原生能力**：Tauri 2、Rust、Android WebView、Kotlin
- **前端**：Vue 3、TypeScript、Vite 5、vue-i18n
- **样式**：自定义 iOS 风格 CSS（rem 字号、CSS 变量主题）、少量 Tailwind
- **核心能力**：EasyTier Rust 核心库、VPN Service、Android Management API

关键目录：

```text
easytier-gui/
├── index.android.html              # Android 移动端 HTML 入口
├── vite.config.android.ts          # Android 专用 Vite 构建配置
└── src/
    ├── main.android.ts             # 移动端入口与中英文文案
    ├── mobile/
    │   ├── IosApp.vue              # 三标签页导航、路由与页面状态
    │   ├── IosForwardTab.vue       # 转发页与页内编辑弹层
    │   ├── IosStatusPage.vue       # 网络运行状态页
    │   ├── IosConfigPage.vue       # 网络配置编辑页
    │   ├── IosSettingsTab.vue      # 设置页
    │   ├── IosMeshHero.vue         # 运行拓扑卡片
    │   ├── IosTrafficChart.vue     # 实时流量图表
    │   ├── IosGroup.vue            # iOS 分组容器
    │   └── ios.css                 # 移动端公共样式与设计变量
    └── composables/                # VPN、后台服务与移动端能力封装
easytier-gui/src-tauri/gen/android/ # Android 原生工程
docs/screenshots/                   # README 界面截图
```

---

## 从源码构建

### 环境要求

- Node.js 20+、pnpm 9+
- Rust 工具链与 Android 目标（`aarch64-linux-android` / `x86_64-linux-android`）
- Android SDK、NDK、JDK 17
- Windows / Linux / macOS 均可构建，需提前配置好 `ANDROID_HOME`、`NDK_HOME`、`JAVA_HOME` 等环境变量

### 1. 构建 Android 前端

```bash
cd easytier-gui
pnpm install
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
node node_modules/vite/bin/vite.js build --config vite.config.android.ts
```

构建产物输出到 `easytier-gui/dist`，Android 入口会被重命名为 `index.html`。

### 2. 构建原生库并打包 APK

前端资源会编译进 Rust 原生库，因此修改前端后需要重新构建原生库再打包。可使用 Tauri Android CLI：

```bash
cd easytier-gui
pnpm tauri android build --apk --target aarch64 --split-per-abi
pnpm tauri android build --apk --target x86_64 --split-per-abi
```

> 注意：Android 前端需使用 `vite.config.android.ts` 单独构建，并跳过 Tauri 默认的 `beforeBuildCommand`，否则会用桌面端入口覆盖 `dist`。

### 3. 签名

仓库不包含签名密钥文件。请在本地准备 `upload-keystore.jks` 与 `keystore.properties`，或使用自己的密钥对 APK 进行 `zipalign` 与 `apksigner` 签名。

---

## 声明与许可

- 本项目基于 [EasyTier](https://github.com/EasyTier/EasyTier) 修改，感谢 EasyTier 团队与社区的开源工作。
- 本项目沿用上游许可证，详见 [LICENSE](LICENSE)（LGPL-3.0）。
- 本项目与 EasyTier 官方无隶属关系；使用中遇到的问题请先确认是否由本 Android 定制版引入。