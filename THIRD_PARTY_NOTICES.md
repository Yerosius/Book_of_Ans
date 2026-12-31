# 第三方许可清单 / Third-Party Notices

本文件列出「答案之書」项目所依赖的开源软件包、字体及资源及其对应许可协议。项目自身的源代码遵循 [MIT 协议](./LICENSE)；书籍正文内容不在开源许可范围内，详见 [内容版权声明](./CONTENT_COPYRIGHT.md)。

---

## 一、运行时依赖（Runtime Dependencies）

| 软件包 | 版本范围 | 许可证 | 项目地址 |
| --- | --- | --- | --- |
| `react` | `^19.0.1` | MIT | https://github.com/facebook/react |
| `react-dom` | `^19.0.1` | MIT | https://github.com/facebook/react |
| `lucide-react` | `^0.546.0` | ISC | https://github.com/lucide-icons/lucide |
| `vite` | `^8.3.0` | MIT | https://github.com/vitejs/vite |
| `@vitejs/plugin-react` | `^6.1.1` | MIT | https://github.com/vitejs/vite-plugin-react |
| `@tailwindcss/vite` | `^4.3.3` | MIT | https://github.com/tailwindlabs/tailwindcss |

## 二、开发与构建依赖（Development Dependencies）

| 软件包 | 版本范围 | 许可证 | 项目地址 |
| --- | --- | --- | --- |
| `tailwindcss` | `^4.3.3` | MIT | https://github.com/tailwindlabs/tailwindcss |
| `autoprefixer` | `^10.4.21` | MIT | https://github.com/postcss/autoprefixer |
| `typescript` | `^7.0.2` | Apache-2.0 | https://github.com/microsoft/TypeScript |
| `esbuild` | `^0.28.2` | MIT | https://github.com/evanw/esbuild |
| `tsx` | `^4.21.0` | MIT | https://github.com/privatenumber/tsx |
| `vite-plugin-pwa` | `^2.0.0` | MIT | https://github.com/vite-pwa/vite-plugin-pwa |
| `@types/node` | `^22.14.0` | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `@types/react` | `^19.3.0` | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `@types/react-dom` | `^19.3.0` | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |

> 注：`vite-plugin-pwa` 在构建与运行时引入 `workbox-*` 系列库（Google LLC），遵循 MIT 协议。实际安装的完整传递依赖许可信息以 `node_modules` 中各软件包自带的 `LICENSE` 文件为准。

## 三、本地自托管字体资源（Self-Hosted Fonts）

以下字体随应用本地打包自托管（不向外部字体服务器发送请求），均遵循 **SIL Open Font License 1.1**：

- **Cormorant Garamond** — Christian Thalmann（Catharsis Fonts）
- **Noto Serif SC（`@fontsource-variable/noto-serif-sc`）** — Google / Adobe（完整覆盖简繁常用及扩展字形与可变字重）

无衬线辅助界面文案优先调用系统原生字体栈（PingFang SC / Hiragino Sans GB / Microsoft YaHei）。

## 四、音频与视觉资源

- **音效**：所有翻书、纸张摩擦、书签插拔、火焰与环境音效均由本项目通过浏览器 Web Audio API 实时程序化合成，不依赖任何第三方采样音频文件，代码遵循 MIT 协议。
- **物理与动画**：纸张燃烧、烟雾与烛火模拟基于原生 Canvas 2D 程序化实现，代码遵循 MIT 协议。
- **图像资源**：应用内的铜版画插图、书桌背景、皮革封面纹样、应用图标及社交分享图（`og-image.jpg`）均为项目定制生成的静态位图资源；如需单独再分发，请确认对应生成工具与平台的使用条款。

## 五、许可协议摘要

- **MIT License**：允许自由使用、复制、修改、合并、出版、分发、再许可及销售软件副本，须保留版权声明与许可声明，按“原样”提供，不作任何担保。
- **ISC License**：与 MIT 类似，允许在保留版权与许可声明的前提下自由使用、修改与分发。
- **Apache License 2.0**：允许自由使用、修改、分发及专利授权，须保留版权声明、许可文本及显著修改说明。
- **SIL Open Font License 1.1**：允许免费使用、嵌入与再分发字体，不得单独出售字体本身，修改衍生版本需遵循同名限制。

完整的标准协议文本可分别查阅 `https://opensource.org/licenses/` 与 `https://openfontlicense.org/`。
