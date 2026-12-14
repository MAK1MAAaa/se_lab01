# Lab1 Phase 1：架构与开发记录

Git 仓库：[https://github.com/MAK1MAAaa/se_lab01](https://github.com/MAK1MAAaa/se_lab01)

最终提交标签：[final](https://github.com/MAK1MAAaa/se_lab01/tree/final)

本文件为可单独提交的作业 README.md，包含架构方案、过程记录、一致性自查和质量保证手段；源代码、测试、示例及分步提交历史均可在上述仓库中查看。

本工程实现 TypeScript 面向对象 SVG 命令行编辑器，范围为 rect、circle、ellipse、line、text、g 六种内置元素。box 和插件加载属于后续阶段。本文件记录方案及实际迭代，不把 AI 自查写成人类审阅。逐项验收证据见仓库中的 [需求复核报告](https://github.com/MAK1MAAaa/se_lab01/blob/final/doc/requirement-checklist.md)。

## 架构方案

### 模块划分与职责

| 模块 | 职责 | 主要实现 |
| --- | --- | --- |
| `src/domain/` | 封装图形状态、几何变换、父子关系、唯一 id、画布及树约束 | Shape、六种具体图形、ShapeFactory、SvgDocument |
| `src/application/` | 执行用例、编辑事务、历史、树展示及存储端口 | Editor、Command、EditCommand、History、TreeFormatter、SvgRepository |
| `src/application/commands/` | 每条命令的参数约束、编辑意图及结果反馈 | CreateCommand、MoveCommand 等，一类一文件 |
| `src/infrastructure/` | SVG XML 与领域对象转换；本地文件读写 | SvgCodec、LocalSvgRepository |
| `src/presentation/` | 分词、命令分发、交互及脚本运行；入口组装依赖 | CommandParser、CLI 入口等 |
| `tests/` | 领域、应用、SVG 与 CLI 的行为验证 | Node 测试运行器与断言 |
| `examples/` | 可回放命令与外部 SVG 输入 | flowchart.commands、other.svg |
| `scripts/`、`opendesign/` | 附加演示的生成工具与静态回放页，不参与 CLI 运行时依赖 | DemoBuilder、真实状态快照与 OpenDesign 查看器 |

```plantuml
@startuml
skinparam componentStyle rectangle
package "presentation\nCLI / 分词 / 命令分发" as P
package "application\nCommand / Editor / History\nSvgRepository 端口" as A
package "domain\nShape / Group / SvgDocument\nShapeFactory" as D
package "infrastructure\nSvgCodec / LocalSvgRepository" as I
P --> A : 构造并执行命令
P --> I : 仅入口组装具体存储
A --> D : 调用领域行为
I --> A : 实现 SvgRepository
I --> D : 编解码领域树
@enduml
```

### 设计模式如何落地

| 模式 | 实现 | 作用与代价 |
| --- | --- | --- |
| Command（要求项） | 抽象 Command.execute(editor)；每条命令有独立类；编辑命令继承 EditCommand 并实现 apply(document) | CLI 构造和调用命令；一次编辑对应一个历史单元，group 不拆成多次撤销 |
| Composite | Shape 统一 move、scale、setAttribute、clone、summary；Group 持有 Shape 子节点，维护父指针并防环 | 命令无需逐个判断图形类型；叶子与组共用编辑入口，组变换遍历子树 |
| Factory | ShapeFactory 内置类型名映射，支持 CLI 参数创建与 SVG 属性恢复 | 类型分派集中；未知类型统一报错；尚未开放插件注册 API |
| Memento | EditCommand 私有保存编辑前后文档的深拷贝；undo/redo 返回新副本；History 保存命令对象 | 完整恢复分组、删除和层级；复制成本随文档大小增长，历史内存随历史长度增长 |
| 端口与适配器 | 应用层定义 SvgRepository，LocalSvgRepository 实现，入口注入 Editor | 应用层无需访问文件系统，测试可用内存存储；未为不存在的远端需求增加抽象层 |

Editor.executeEdit 先克隆当前文档，在副本执行 apply；成功才捕获快照、替换当前文档并记录历史。解析、参数校验或编辑失败不会提交副本，也不会清空 redo。领域树修改预先验证约束；move/scale 先计算整棵子树的新数值，防止溢出产生部分更新。EditCommand 同一实例只允许捕获一次执行结果，避免复用实例覆盖历史中的旧快照；redo 使用已保存的结果。

History 维护 undo/redo 两栈。成功的新编辑清空 redo；init、read、save、带参数的 canvas 成功后调用 IO 屏障，清空历史并禁止撤销重做，直到下一次编辑。只读 canvas、tree、show、help 不进入历史，也不触发屏障。读写文件失败不会触发屏障。

### 依赖方向规则

1. domain 只依赖领域内部及语言标准能力，不依赖应用、展示、XML 库或文件系统。
2. application（含 commands）可以依赖 domain 和应用层内部类，不得导入 infrastructure、presentation 或具体文件系统实现。SvgRepository 是应用层端口。
3. infrastructure 可以依赖 domain、应用层 SvgRepository 端口、Node 文件工具和 XML 库，不得依赖展示层或操纵历史。
4. presentation 的解析器与运行器依赖应用层；组合入口额外依赖基础设施，构造 LocalSvgRepository 并注入 Editor。其他层不得反向依赖展示层。
5. tests 可导入各被测模块并使用 Node 测试与文件工具，不是运行时依赖；examples 与文档不参与代码依赖。

**两处名称分派及待重构项：**命令名映射只在 CommandParser；图形类型名映射只在 ShapeFactory。其余操作通过命令对象及图形多态完成，编解码器也调用同一工厂。插件阶段应把两处内置映射改成受约束的注册入口；本阶段保留集中映射，不预建插件发现、版本协商或动态加载框架。

### 变化点假设

| 可能变化 | 预留或选择 | 原因与边界 |
| --- | --- | --- |
| 新增图形、box 等复合图形 | Shape 行为与 Group 组合结构；构造集中在 ShapeFactory | 当前仅六种类型；未实现 ShapeProvider 或加载器，不声称插件接入零改动 |
| 新命令或其他交互界面 | Command 对象独立于输入输出；CLI 只构造命令 | 后续界面可复用 Editor；暂不引入 GUI 或 agent 协议 |
| 更换存储介质 | SvgRepository 接口和构造注入 | 只实现本地适配器，不预建凭证、缓存和远端冲突协议 |
| 扩展 SVG/CSS | 编解码集中在 SvgCodec；导入附加属性保留 | 未支持的元素明确拒绝，避免静默丢失；保留属性不等于解释全部语义 |
| 大文档与长历史性能 | 采用整文档快照，领域状态封装在对象内 | 本阶段优先撤销可靠性；未引入结构共享、差量补丁、历史容量限制或持久化撤销日志 |
| 世界坐标与变换矩阵 | 保留导入 transform，几何仍操作局部坐标 | 未实现矩阵求逆、坐标归一或跨父级世界位置保持 |

### 数据与 SVG 语义决策

- 图形及组 id 大小写敏感、全局唯一；导入根 SVG 自带的 id 也纳入防重。读入先预留全部显式 id，再按标签和序号为缺 id 节点命名并警告，避免自动名抢占后面的显式 id。
- create 的 in 只接受现有 g。根画布由 SvgDocument 表达，不是 Shape；根节点的 parent 为 null。
- 跨父级 group 在画布根末尾新建组，按原文档 DFS 顺序收编，不按参数顺序。重复参数、祖先与子孙同时入选、循环归属在修改前拒绝。
- ungroup 只解散嵌套组，子节点按序提升到父组中原组位置；按任务约定拒绝根级组。addto 放到目标组末尾；front/back 仅调整同级顺序。
- 画布宽高、缩放因子须有限且严格为正；坐标允许负数，几何尺寸、半径和 stroke-width 允许零、拒绝负数。数值使用十进制或科学计数，拒绝 NaN、Infinity 和十六进制等语法。省略 fill/stroke 时不生成属性，遵循 SVG 默认。
- set 只允许公共样式、各类型自身几何和 text 内容。导入的 transform、font-size、text-anchor 等可往返保留，但不会扩大修改白名单。g 上样式依照 SVG 继承生效，不批量改写子属性。
- move 给子树局部位置加增量，scale 同乘位置与几何尺寸；text 只缩放 x/y，字体大小等样式不变。已有 transform 原样保留。group/addto/ungroup 重挂时保留局部属性，**不会重算世界坐标或补偿继承样式**，因此有 transform 或父级样式的节点重挂后可能改变外观。
- 输入要求 SVG XML 命名空间，支持使用该命名空间的前缀。根 viewBox 和其他根属性保留；缺省尺寸取 viewBox 或 800×600。根尺寸支持无单位或 px，不支持百分比等单位。canvas 只改宽高，不重写已导入 viewBox。
- 无参数 save 使用最近成功 read 的路径。新文档的第一次成功 save 建立默认路径；后续 save copy.svg 只保存副本，不切换默认路径；成功 read 重新设定，init 清空。失败保存不会建立或改变默认路径。
- XML 库处理文本与属性转义；保存时把 CR 以及属性中的换行、制表符编码为字符引用，避免 XML 再解析的换行归一化改变内容。畸形 XML、重复 id、DOCTYPE、错误命名空间、未知元素、叶子中的子元素等读入失败。注释和原排版不属于领域内容，保存不保证字节级相同；往返目标是受支持树结构和属性语义。
- LocalSvgRepository 在同目录写唯一临时文件，完成后 rename 替换目标，失败清理临时文件，避免已有文件半写；未提供断电持久化保证。

本实现是受限 SVG 编辑内核，不是完整的通用 SVG/CSS 编辑器。

## 过程记录

记录来自实际实现、工具输出和 AI 工程自查。用户要求按任务文档本地创建工程；没有发生用户逐段审阅、人工验收或同学评审，不作此类记载。

| 迭代 | 发现或讨论 | 判断与处理 |
| --- | --- | --- |
| 需求拆解 | 文档同时描述六种类型与未来 box，容易越过 Phase 1 | 按阶段边界只实现六类；未知类型统一报错；先确立模块职责和依赖方案 |
| 领域契约 | 跨父级 group 新组位置与顺序未完全明确 | 选根末尾建组、原树 DFS 顺序，写入代码注释及本文 |
| 失败原子性 | 容器后部元素溢出可能留下前部修改 | 整树先算后写，应用层再用副本文档提交；定向断言验证溢出时其他节点不变 |
| SVG 往返 | 仅保存 CLI 白名单会丢失 transform、字体属性和根 viewBox | 增加附加属性与 rootAttributes 保留，clone 同步保留；set 白名单保持独立 |
| 自动 id | 顺序补 id 可能抢占文档后面才出现的显式 id | 编解码先扫描显式 id 再自动分配；测试覆盖无名 rect 后出现 rect1 |
| XML 边界 | 解析库可能自动修复部分畸形输入 | 对解析 warning/error 即拒绝，测试畸形标记、重复属性、未知实体与命名空间 |
| 画布一致性 | 领域原允许 0，codec 要求正尺寸，保存后可能读不回 | 统一 SvgDocument 构造/resize 为有限正数；图形自身零尺寸仍合法 |
| 数值一致性 | Number 可接受十六进制等非 SVG 坐标写法，与应用参数校验不同 | 工程审查后把工厂和 set 统一到十进制/科学计数校验 |
| 历史保护 | 重复执行同一个编辑命令实例可能覆盖旧历史快照 | capture 增加单次执行约束，redo 从已捕获快照恢复 |
| 根 id 防重 | 导入根 SVG 有 id 时，新建图形可能占用该 id | 将根 id 纳入新增和分组的唯一性校验 |
| 历史与 IO | 显示、编辑与 IO 不能统一执行后入栈 | EditCommand 存快照、History 管双栈和屏障；失败操作保留历史 |
| 入口核验 | 类级测试不能单独证明脚本、提示符与退出码正确 | 增加入口测试；回放流程图，并对编译产物验证脚本报错后继续、最终退出 1 |
| 保存路径复核 | read original.svg → save copy.svg → save 原实现最后写副本，违反读入路径默认语义 | 保存副本不再替换默认路径；补两项应用回归，覆盖重新 read、init、首次成功保存与失败保存 |
| 文本字符复核 | 合法文本中的 CR 字符引用保存后若成为原始 CR，再读入会被 XML 归一化为 LF | 序列化显式保留 CR 字符引用及属性空白；补一项 SVG 回归，覆盖 CR、CRLF 与重复往返 |
| 展示改进 | 用户要求在不偏离任务书的前提下探索美化 | 使用一次性 OpenDesign 蓝橙演示页，保留原 CLI；九帧数据经现有 CommandRunner 和 History 真实生成，不增加图形类型或 set 属性 |

## 一致性自查

### 模块划分

实际遵循初版 domain/application/infrastructure/presentation 分层，命令细分为 application/commands。每个类在同名文件；文本领域类名 TextShape，避免与 DOM Text 混淆。文档、样例与测试分列 doc/examples/tests。

修订记录：从初版模块表细化了命令目录；补充根属性保存、根末尾分组、严格正画布、局部坐标与样式继承边界。差异已纳入最终方案，没有保留隐含规则。

### 依赖方向

| 抽样点 | 实际依赖 | 结论 |
| --- | --- | --- |
| domain/Shape、Group、SvgDocument | 仅领域内部 | 符合；无 IO、XML 或 CLI 依赖 |
| application/Editor | SvgDocument、History、EditCommand、SvgRepository | 符合；通过端口访问存储 |
| commands/CreateCommand | ShapeFactory、SvgDocument、Arguments、EditCommand | 符合；不导入具体 IO |
| infrastructure/SvgCodec | XML 库、领域模型与工厂 | 符合；不再次按标签选择具体类 |
| infrastructure/LocalSvgRepository | 应用存储端口、领域文档、codec、Node 文件工具 | 符合；基础设施实现端口 |
| presentation 入口 | 应用对象、LocalSvgRepository | 属明确允许的组装依赖；解析和执行走应用层 |

对 42 个 TypeScript 源文件的 123 条内部导入和类名/文件名进行静态核对，未发现依赖方向或一类一文件违规；抽样结果如上。源码也未发现 switch 或按图形类型名比较的额外分派。两处名称映射保留为插件阶段待重构项。此判断针对当前实现，后续改动应重新检查。

## 质量保证手段

严格 TypeScript 启用 strict、noUncheckedIndexedAccess、exactOptionalPropertyTypes、noImplicitOverride 和未使用项检查。npm run check 顺序执行类型检查、行为测试、生产构建。测试使用 Node 测试运行器，不额外引入测试框架。

| 范围 | 核验内容 | 保护目标 |
| --- | --- | --- |
| 领域模型 | 六类图形、默认样式、非法数值、缩放、容器递归、深拷贝 | 几何与封装正确，溢出不部分提交 |
| 树结构 | 跨父分组顺序、祖孙与循环拒绝、重复 id、嵌套解组、z-order | 层级不损坏、完整子树恢复 |
| Command/History | 单命令撤销、redo 清空、失败保留 redo、实例复用、IO 屏障、只读命令 | 事务与历史边界正确 |
| SVG 往返 | 六类嵌套、中文与转义、自动 id 避让、根属性和 transform 保留 | save/read 维持受支持模型 |
| 输入边界 | 畸形 XML、命名空间、重复 id、未知元素、非法嵌套、DOCTYPE、单位 | 不支持内容明确拒绝 |
| 文件适配器 | 缺文件、解析错误、替换保存、失败和临时文件清理 | 区分错误并防止半写覆盖 |
| CLI | 引号、注释、提示符、error 前缀、help、脚本遇错继续与退出码 | 交互与自动回放可用 |
| 典型场景 | flowchart 回放、产物读回；保存 SVG 可由浏览器打开 | 验证用户入口到存储的协作 |

最终核验日期：2026-10-20。验证环境 Node.js 24.22.0、npm 11.19.1，项目要求 Node.js >=22。

| 已执行检查 | 结果 |
| --- | --- |
| 原交付基准 `fa00319` 的 `npm run check` | 类型检查、31 项测试及生产构建通过；这是原基准结果 |
| 本次复核后的 `npm run check` | 类型检查、34 项行为测试（22 项应用、4 项 CLI、8 项 SVG/文件测试）和生产构建全部通过 |
| `npm run cli -- --script examples/flowchart.commands` | 退出 0，完成移动/撤销/重做和文本修改，生成 8 元素流程图 |
| 示例 SVG 读回及再次编解码 | flowchart.svg 为 8 元素、文字为“处理数据 v2”；other.svg 为 7 元素，按约定补 rect1 并警告 |
| 编译产物脚本错误检查 | 使用 `node dist/presentation/main.js --script ...`；未知 box 报错后仍创建后续图形，最终退出 1 |
| 架构与类命名静态核对 | 42 个源文件、123 条内部导入，0 个依赖方向或类名/文件名违规 |
| `npm run demo:build` 与新版 CLI 脚本回放 | 生成九阶段真实状态；保存的新版 SVG 含 10 元素，读回位置与文字一致，保存后 undo 屏障已检查 |
| 演示生成工具类型检查 | DemoBuilder 连同依赖源文件独立严格类型检查通过 |
| 独立代理浏览器检查 | 九帧 SVG 与真实输出、步骤跳转、上/下一步、播放/暂停、末帧自动停止、重置、结构树、Tab 焦点及查看器入口通过；重置按钮触达不足已修为至少 44×44 px |

Git 开发过程保留方案、领域、命令与 IO、测试、文档等五次原始提交，再分步增加本次修复、验收记录和可视化演示。原交付 `fa00319` 保存在 `phase1-before-review` 标签；`final` 用于本次交付的最后提交。远端为 [MAK1MAAaa/se_lab01](https://github.com/MAK1MAAaa/se_lab01)，可用 `git log --oneline`、`git show final`、`git ls-remote origin refs/heads/main refs/tags/final 'refs/tags/final^{}'` 核对远端 main 与 final 解引用后的提交。原任务未给截止时间，无法核验是否在截止前打标。

已进行独立代理的真实浏览器检查，未宣称人工签字验收或覆盖率达标。自动化验证覆盖任务命令与明确的失败边界；本节所述 SVG 范围、坐标和样式限制仍然适用。

视觉改进是附加展示，不属于 Phase 1 的必需功能。`opendesign/mockups/cli-showcase/` 展示预录命令状态，不作为图形编辑器前端；字体来自可读回的 SVG 根属性模板，箭头由三条 line 组成。生成工具仅依赖已有各层对象，运行时各层均不反向依赖该工具或展示页。

---

# VSCode 扩展

扩展位于 `vscode-extension/`，使用自己的依赖锁文件和构建配置。源码、测试、示例和截图取自独立仓库的 `7ae5f56`，本节补充同仓运行步骤与复用分析。[扩展目录](../vscode-extension/) · [原始版本](https://github.com/lazyy11/svg-vscode-extension/tree/7ae5f56a1d37136dbe69fdafa3f0bf400d7c98bd)

从仓库根目录执行以下命令。

```sh
cd vscode-extension
npm ci
npm run compile
npm test
```

在 VSCode 中单独打开 `vscode-extension/`，按 **F5** 启动扩展开发宿主。在新窗口打开该目录下的 `examples/`，用文本编辑器查看 `demo.svg`。[示例文件](../vscode-extension/examples/demo.svg) · [调试配置](../vscode-extension/.vscode/launch.json)

## A.1 文件标记

Explorer 在 `demo.svg` 和 `malformed.svg` 旁显示 `[]`。扩展只按路径和文件类型判断，普通文本文件 `notes.txt` 和目录 `fake.svg/` 均无标记。

![Explorer 中两个 SVG 文件显示方括号，文本文件和目录没有标记](../vscode-extension/docs/images/vscode-svg-badge.png)

## A.2 大纲与源码定位

在 Outline 中展开 `svg#canvas → g#flowchart → g#node-start`。选中 `rect#start` 后，编辑器定位到第 12 行的 `rect` 标签名。同级的 `text` 缺少 id，大纲直接显示标签名。

![Outline 中选中 rect#start，编辑器定位到 demo.svg 的第 12 行](../vscode-extension/docs/images/vscode-svg-outline.png)

用 VSCode 1.149.0 的扩展宿主验证编辑过程。把 `id="start"` 改为 `id="begin"`，保存前大纲已显示 `rect#begin`。删除 `</svg>` 后符号列表为空，恢复原文后 `rect#start` 重新出现。打开残缺示例也得到空列表。[残缺示例](../vscode-extension/examples/malformed.svg) · [解析与恢复测试](../vscode-extension/test/svgOutlineParser.test.ts) · [符号范围测试](../vscode-extension/test/svgDocumentSymbolProvider.test.ts)

## A.3 宿主调用与设计模式

VSCode 按 `onStartupFinished` 激活扩展。`activate(context)` 注册文件装饰和文档符号两个提供者，把注册返回的对象交给 `context.subscriptions` 管理。Explorer 请求装饰信息时，扩展返回 `FileDecoration`。打开或编辑 SVG 文本时，扩展读取当前文本并返回嵌套的 `DocumentSymbol[]`。VSCode 负责绘制标记和大纲、响应点击以及定位源码。[扩展入口](../vscode-extension/src/extension.ts) · [注册测试](../vscode-extension/test/extension.test.ts)

- **Decorator** 的共同点是为现有对象附加展示信息。经典装饰器与组件实现相同接口，持有组件并转发调用。这里 VSCode 持有 Explorer 节点，按 URI 回调 `FileDecorationProvider`，再把提供者返回的标记叠加到原有文件名旁。[文件装饰提供者](../vscode-extension/src/providers/svgFileDecorationProvider.ts)
- **Adapter** 通过对象组合转换接口。两个提供者分别实现 VSCode 要求的接口，持有 `SvgFileRule` 和 `SvgOutlineParser`。前者把文件判定结果转换为装饰，后者用 `document.positionAt()` 把元素和标签名的字符偏移转换为 `range` 与 `selectionRange`。[符号提供者](../vscode-extension/src/providers/svgDocumentSymbolProvider.ts)

### Phase 1 代码复用分析

| 环节 | Phase 1 的行为 | 扩展的取舍 |
| --- | --- | --- |
| 解析 | `SvgCodec.decode()` 检查根元素和命名空间，`readShape()` 通过工厂构造图形，给匿名元素补 id。 | `SvgOutlineParser.parse()` 直接扫描编辑中的文本，保留原始标签、可选 id 和字符偏移。这样 `<text>` 显示为 `text`，半写的标签也可以暂时返回空大纲。 |
| 模型 | `Shape` 需要非空 id，`Group` 维护子节点与父指针，供移动、分组等编辑操作使用。 | 沿用有序子树结构。`SvgOutlineNode` 保存元素范围和标签名范围，支持无 id 元素及准确跳转。CLI 图形模型缺少这两组源码位置。 |
| 遍历 | `TreeFormatter.branches()` 按子节点顺序深度优先访问，将缩进、连接线和图形摘要拼成文本行。 | 复用遍历顺序。`toDocumentSymbol()` 递归构造 `children`，保留层级与选区，交由 VSCode 绘制。 |

可对照 `final` 标签中的实现和扩展的定位模型。[SvgCodec](https://github.com/MAK1MAAaa/se_lab01/blob/final/src/infrastructure/SvgCodec.ts) · [Shape](https://github.com/MAK1MAAaa/se_lab01/blob/final/src/domain/Shape.ts) · [TreeFormatter](https://github.com/MAK1MAAaa/se_lab01/blob/final/src/application/TreeFormatter.ts) · [SvgOutlineParser](../vscode-extension/src/core/svgOutlineParser.ts) · [SvgOutlineNode](../vscode-extension/src/core/svgOutlineNode.ts)

---

# Lab1 Phase 2：CLI 内核与扩展点（成员 A）

本节记录 Phase 2 的 CLI 插件式微内核、四类扩展点、双装配加载器以及全部正式插件的架构与验收记录（Phase 1 `final` 标签保留于 `e422167`）。成员 A 完成了内核扩展点契约、每实例注册表与暂存回滚、默认装配迁移（6 种图形 + 19 条命令）、树装饰与复合容器接缝、属性事务分发、ADR 0001、Phase 1 字节回归与 `docs/metrics/` 生成脚本（PR #2）；随后成员 B 合入了双装配加载器与故障恢复（PR #4），成员 C 合入了 `box` 与 `modified-star` 插件及 ADR 0003/0004（PR #3），成员 D 合入了 `stats`、`dir` 命令插件与 `vscode-extension/` 扩展（PR #5）。当前 `main` 已集齐上述全部 CLI 扩展与 VSCode 扩展交付项。

- 完整接口参考：[Phase 2 扩展接口文档](phase2-extension-api.md)
- 需求与计划归档：[Phase 1 作业原文](../docx/phase_cli_1.md) · [Phase 2 作业原文](../docx/phase_cli_2-研-1.md) · [成员 A 实施计划](../docx/phase2-cli-kernel.md)
- 代码度量报告（Git 历史自动生成）：[CLI 重构度量报告](../docs/metrics/README.md) · [文件清单与职责](../docs/metrics/file-inventory.md)（运行 `npm run metrics` 从 `final` 对比 `p2` 或当前 `HEAD` 复现）

## 扩展点清单

插件统一通过公开出口 [src/extension/index.ts](../src/extension/index.ts) 导入领域抽象、命令基类与扩展点接口，不得导入内核内部实现或 `src/assembly/`。

| 扩展点 | 接口文件与职责 | 注册入口 | 内核调用位置（真实文件与函数名） | 已有实现 | 禁用 / 未加载扩展时的行为 | 契约违规报错 | 验证测试 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `PluginContext` / `Plugin` | [PluginContext.ts](../src/application/PluginContext.ts)<br/>向插件暴露受约束的四类注册方法；由 [PluginRegistry.ts](../src/application/PluginRegistry.ts) 与 [StagedPluginContext.ts](../src/application/StagedPluginContext.ts) 提供每实例注册隔离、清单核对与原子回滚 | `PluginRegistry.activatePlugin()` / `beginStaging()` / `AppRuntime.activatePlugin()` | [AppRuntime.ts](../src/assembly/AppRuntime.ts) 构造器（默认加载 `BuiltinPlugin`）与 `activatePlugin()`；[PluginRegistry.ts](../src/application/PluginRegistry.ts) `activatePlugin()`、`beginStaging()`、`verifyContributes()` | [BuiltinPlugin.ts](../src/assembly/BuiltinPlugin.ts)；4 个正式插件 [box](../src/plugins/box/index.ts)、[modified-star](../src/plugins/modified-star/index.ts)、[stats](../src/plugins/stats/index.ts)、[dir](../src/plugins/dir/index.ts)；测试插件见 `tests/*.test.ts` | 仅激活 `BuiltinPlugin` 时，CLI 与 Phase 1 逐字节一致；空 `PluginRegistry` 不预注册任何内置类型或命令 | 重名报 `duplicate registration: <category>/<name>`；空名报 `invalid registration name for <category>: <empty>`；清单不一致报 `plugin manifest mismatch: <name> (declared: …, registered: …)`；闭合会话继续注册报 `staging session is already closed`；`activate` 抛错自动回滚全部暂存项 | [plugin-kernel.test.ts](../tests/plugin-kernel.test.ts)、[extension-integration.test.ts](../tests/extension-integration.test.ts)、[plugin-loader.test.ts](../tests/plugin-loader.test.ts)、[plugin-assembly-cli.test.ts](../tests/plugin-assembly-cli.test.ts) |
| `ShapeProvider` | [ShapeProvider.ts](../src/domain/ShapeProvider.ts)<br/>定义图形类型注册名、对应 SVG 标签、容器标志、CLI `create` 构造与 SVG `fromSvg` 读回 | `PluginContext.registerShape()` → `ShapeFactory.register()` | [ShapeFactory.ts](../src/domain/ShapeFactory.ts) `create()`、`resolveSvgProvider()`、`fromAttributes()`；[CreateCommand.ts](../src/application/commands/CreateCommand.ts) `CreateCommand.apply()`；[SvgCodec.ts](../src/infrastructure/SvgCodec.ts) `SvgCodec.readShape()`；[HelpCommand.ts](../src/application/commands/HelpCommand.ts) `HelpCommand.execute()` | 默认装配中的 6 类：`RectShapeProvider`、`CircleShapeProvider`、`EllipseShapeProvider`、`LineShapeProvider`、`TextShapeProvider`、`GroupShapeProvider`（`src/assembly/shapes/`）；正式插件 [BoxShapeProvider](../src/plugins/box/index.ts)（`box` 复合容器）；测试实现 `TestCompositeBox`、`BadgeCard`、`SquareShapeProvider` | `create` 未知类型报 `error: unknown shape type: <type> (is the plugin loaded?)`；SVG 中未知标签报 `error: invalid SVG: unknown shape type: <tag> (is the plugin loaded?)`；带 `data-kind` 的 `<g>` 在未装插件时退化为内置 `g` provider 并保留 `data-kind` 属性 | 缺少 `type`/`svgTag`/`isContainer`/`create`/`fromSvg` 分别报 `invalid shape provider` 或具体字段缺失错误；重名报 `duplicate registration: shapes/<type>`；`create`/`fromSvg` 抛错由 `CommandRunner` 或 `SvgCodec` 原子拒绝并保留原文档 | [plugin-kernel.test.ts](../tests/plugin-kernel.test.ts)、[tree-and-container.test.ts](../tests/tree-and-container.test.ts)、[box-plugin.test.ts](../tests/box-plugin.test.ts)、[member-c-transcript.test.ts](../tests/member-c-transcript.test.ts)、[phase1-baseline.test.ts](../tests/phase1-baseline.test.ts) |
| `Command` / `CommandProvider` | [Command.ts](../src/application/Command.ts) & [CommandProvider.ts](../src/application/CommandProvider.ts)<br/>定义命令名称、语法/说明、`help` 渲染及命令实例构造 | `PluginContext.registerCommand()` → `CommandRegistry.register()` | [CommandRegistry.ts](../src/application/CommandRegistry.ts) `create()`；[CommandParser.ts](../src/presentation/CommandParser.ts) `CommandParser.parse()`；[CommandRunner.ts](../src/presentation/CommandRunner.ts) `CommandRunner.run()`；[HelpCommand.ts](../src/application/commands/HelpCommand.ts) `HelpCommand.execute()` | 默认装配中的 19 条命令（`init`、`read`、`save`、`canvas`、`create`、`delete`、`move`、`scale`、`set`、`group`、`ungroup`、`addto`、`front`、`back`、`tree`、`show`、`help`、`undo`、`redo`）；正式插件 [StatsCommand](../src/plugins/stats/index.ts) 和 [DirCommand](../src/plugins/dir/index.ts)；测试命令 `PingCommand`、`CountLeafCommand`、`NoDocEnvCommand` | 未注册命令报 `error: unknown command: <name>`；不加载额外命令时 `help` 与 Phase 1 逐字节相同；不访问 `editor.document` 的命令在未 `init`/`read` 时仍可执行 | 缺少 `name`/`usage`/`description`/`create` 或 `renderHelp` 非函数报 `invalid command provider`；重名报 `duplicate registration: commands/<name>`；`execute()` 抛错由 `CommandRunner.run()` 转为单行 `error: ...`，失败编辑不入历史 | [plugin-kernel.test.ts](../tests/plugin-kernel.test.ts)、[extension-integration.test.ts](../tests/extension-integration.test.ts)、[stats-plugin.test.ts](../tests/stats-plugin.test.ts)、[dir-plugin.test.ts](../tests/dir-plugin.test.ts)、[command-plugins-cli.test.ts](../tests/command-plugins-cli.test.ts)、[phase1-baseline.test.ts](../tests/phase1-baseline.test.ts) |
| `TreeDecorator` | [TreeDecorator.ts](../src/application/TreeDecorator.ts)<br/>为 `tree` / `tree <id>` 的根行与每个图形行尾追加标签，并可监听 `Editor` 成功提交事件维护实例内状态 | `PluginContext.registerTreeDecorator()` → `PluginRegistry.listTreeDecorators()` & `dispatchEditorEvent()` | [TreeFormatter.ts](../src/application/TreeFormatter.ts) `TreeFormatter.tree()`、`formatShapeLine()`、`applyDecorators()`、`branches()`；[TreeCommand.ts](../src/application/commands/TreeCommand.ts) `TreeCommand.execute()`；[Editor.ts](../src/application/Editor.ts) `Editor.emit()`、`getTreeState()` | 正式插件 [BoxTypeLabel](../src/plugins/box/index.ts)（`(box)`）与 [ModifiedStar](../src/plugins/modified-star/index.ts)（`*`）；测试实现 `TypeLabelDecorator`、`DirtyStarDecorator`、`card-tag` | 零装饰器时 `tree` / `tree <id>` 与 Phase 1 输出逐字节一致；`show` 不受装饰器影响 | 缺少 `name`/`decorate` 或 `onEditorEvent` 非函数报 `invalid tree decorator`；重名报 `duplicate registration: decorators/<name>`；`decorate()` 抛错在 `TreeFormatter.applyDecorators()` 包装为 `error: tree decorator "<name>" failed: <reason>`，文档与历史不变 | [tree-and-container.test.ts](../tests/tree-and-container.test.ts)、[extension-integration.test.ts](../tests/extension-integration.test.ts)、[box-plugin.test.ts](../tests/box-plugin.test.ts)、[modified-star.test.ts](../tests/modified-star.test.ts)、[member-c-transcript.test.ts](../tests/member-c-transcript.test.ts) |
| `AttributeHandler` | [AttributeHandler.ts](../src/application/AttributeHandler.ts)<br/>为特定 `(shapeId, attr)` 定义领域语义与多节点属性修改，参与 `set` 单次原子事务 | `PluginContext.registerAttributeHandler()` → `PluginRegistry.listAttributeHandlers()` | [SetCommand.ts](../src/application/commands/SetCommand.ts) `SetCommand.apply()`；[AttributeDispatcher.ts](../src/application/AttributeDispatcher.ts) `AttributeDispatcher.dispatch()`；[ScopedAttributeTransaction.ts](../src/application/ScopedAttributeTransaction.ts)；[Editor.ts](../src/application/Editor.ts) `Editor.executeEdit()` | 正式插件 [BoxAttributeHandler](../src/plugins/box/index.ts)（`box-attributes`：`fill` / `label`）；测试实现 `card-attributes`、`palette-sync` 等 | 零处理器命中时回退 Phase 1 `Shape.setAttribute()`（保留白名单及 `error: unknown attribute: <attr>`） | 缺少 `name`/`handles`/`apply` 报 `invalid attribute handler`；重名报 `duplicate registration: attributes/<name>`；多命中拒绝并按字典序报 `error: conflicting attribute handlers: <id>.<attr> (<names>)`；返回 Promise 报 `attribute handler "<name>" must be synchronous`；过期访问事务报 `attribute transaction is no longer active`；任何异常回滚副本且不转入默认 setter | [attribute-handler.test.ts](../tests/attribute-handler.test.ts)、[extension-integration.test.ts](../tests/extension-integration.test.ts)、[box-plugin.test.ts](../tests/box-plugin.test.ts) |

## Phase 2 模块划分、依赖方向与团队交接路径

```plantuml
@startuml
skinparam componentStyle rectangle
package "assembly (组合根、双装配加载器与内置装配)\nmain.ts / startCli / AppRuntime / BuiltinPlugin\nloader/* (PluginLoader) / shapes/*" as ASM
package "presentation\nCli / Tokenizer / CommandParser / CommandRunner" as P
package "application\nEditor / History / TreeFormatter\nPluginRegistry / AttributeDispatcher / commands/*" as A
package "domain\nShape / Group / SvgDocument\nShapeFactory / ShapeProvider" as D
package "infrastructure\nSvgCodec / LocalSvgRepository" as I
package "extension\nsrc/extension/index.ts (插件公开出口)" as EXT
package "plugins (独立插件包)\nbox / modified-star / stats / dir" as PLG

ASM --> P : 组装 Cli / CommandRunner / CommandParser
ASM --> A : 创建 PluginRegistry / Editor / Dispatcher
ASM --> I : 注入 LocalSvgRepository / SvgCodec
ASM --> D : 注册 6 种内置 ShapeProvider
ASM ..> PLG : 代码 / 配置双装配加载
P --> A : 通过 CommandRegistry 解析并执行 Command
A --> D : 调用领域模型与 ShapeFactory / ShapeProvider
I --> A : 实现 SvgRepository
I --> D : 通过 ShapeFactory.resolveSvgProvider 编解码
EXT --> A : 导出扩展点接口与只读视图
EXT --> D : 导出 Shape / Group / ShapeProvider
PLG --> EXT : 仅依赖公开抽象与扩展点
@enduml
```

代码度量脚本与零内核差异核验的路径分类（均以实际存在目录为准）：

| 类别 | 对应路径 | 说明 |
| --- | --- | --- |
| **内核（核心领域、应用与通用基础设施）** | `src/domain/`、`src/application/`（含 `src/application/commands/`）、`src/infrastructure/`、`src/presentation/Cli.ts`、`src/presentation/CommandParser.ts`、`src/presentation/CommandRunner.ts`、`src/presentation/Tokenizer.ts`、`src/extension/` | `ShapeFactory.ts` 不再导入任何具体图形；`CommandParser.ts` 不再导入任何具体命令；新增插件时上述路径差异必须为空 |
| **装配处与内置提供者** | `src/assembly/`（含 `loader/` 与 `shapes/`）、`src/presentation/main.ts` | 组合根 `AppRuntime.ts`、`startCli.ts`、双装配加载器 `loader/*`、默认内置插件 `BuiltinPlugin.ts` 及 6 个内置 `ShapeProvider` |
| **外部插件** | `src/plugins/box/`、`src/plugins/modified-star/`、`src/plugins/stats/`、`src/plugins/dir/` | 各为独立插件包与 `package.json` 清单，仅导入 `src/extension/index.ts`，在各运行时实例中通过 `PluginContext` 激活 |

### 跨成员接缝说明

- **对接成员 B（双装配与度量）**：提供 `Plugin`、`PluginContext`、`PluginManifestContributes`、`PluginRegistry.beginStaging()` / `verifyContributes()` / `activatePlugin()`；同一 `StagedPluginContext` 同时支持代码装配与配置装配的声明校验和整插件失败回滚。
- **对接成员 C（`box` 与 `modified-star`）**：
  - `Shape.svgTag`、`Shape.treeLabel`、`Shape.canUngroup`、`Shape.validateStructure()` 与 `Group.assertCanDetach()` / `checkDetach()` / `cloneChildrenInto()` 支持受保护复合容器；`SvgDocument.bringFront()` / `sendBack()` 通过 `Group.add()` 原地重排同父子节点，不误触发跨父脱离拦截；`SvgCodec.readShape()` 先解出子元素再传给 `ShapeProvider.fromSvg()` 并提供 `warn()` 回调。
  - `Editor.onEvent`（`init` / `read` / `save` / `canvas` / `edit` / `undo` / `redo`）与 `TreeRenderState`（`savedDocument`、`revision`、`hasSavedBaseline`）供 `modified-star` 封装独立实例状态机；`TreeFormatter` 对根行、后代行与 `tree <id>` 子树根行统一按注册顺序拼接非空行尾标签。
- **对接成员 D（`stats` 与 `dir`）**：`Editor.viewDocument()` 返回按原文档子节点顺序构建的深冻 `ReadonlyDocumentView`（`stats` 可按 DFS 统计叶子与容器，不触碰历史）；`Editor.hasDocument` 允许不依赖当前文档的命令（如 `dir`）在 `init` / `read` 之前直接执行。

### 装配路径支持与第 7 节交付对照

- 两种装配都由 [PluginLoader.ts](../src/assembly/loader/PluginLoader.ts) 读取插件包清单，将插件、选项、声明三者一起传给 [AppRuntime.activatePlugin()](../src/assembly/AppRuntime.ts)。注册表先暂存本次激活的全部注册，核对四类名称集合后一次提交。单个插件失败时 CLI 输出一行诊断，继续处理下一项。
- **阶段交付状态对照（第 7 节）**：

| 第 7 节交付项 | 当前状态 | 负责方与说明 |
| --- | --- | --- |
| 四类扩展点接口、默认装配迁移、Phase 1 字节回归与接口文档 | **已完成（已合入 `main`）** | 成员 A（见扩展点清单、[phase2-extension-api.md](phase2-extension-api.md)） |
| `docs/metrics/` 生成脚本与全量度量 | **已刷新至 `main`（`692baa0`）** | [GenerateMetrics.ts](../scripts/GenerateMetrics.ts) 与 [docs/metrics/README.md](../docs/metrics/README.md)；打 `p2` 后可再执行 `npm run metrics` 复核 `final..p2` |
| ADR（≥ 3 条） | **ADR 0001、0003、0004 已编写** | 见 ADR 索引 |
| 双装配入口、配置与失败回滚 | **已完成（已合入 `main`）** | 成员 B，见[加载器测试](../tests/plugin-loader.test.ts)与[双装配 CLI 测试](../tests/plugin-assembly-cli.test.ts) |
| `box`、`modified-star`、Phase 1 §6.1 回放 | **已完成（已合入 `main`）** | 成员 C，见下方成员 C 交付记录 |
| `stats`、`dir` | **已完成（已合入 `main`）** | 成员 D，已接入代码与配置两种装配，见[成员 D 命令插件](#成员-d-命令插件) |
| VSCode 扩展 A.1–A.3 | **已完成（已合入 `main`）** | 已收录扩展源码、示例、测试、两项截图与复用分析，见[扩展源码](../vscode-extension/) · [运行与验收](#vscode-扩展) |
| tag `p2` 与收尾确认 | **CLI、VSCode 扩展与度量已就绪** | 待确认第三部分（`dsh` 插件）归属后统一打 `p2` 标签 |

### 双装配使用方法

**方式 A**　在启动入口的 `plugins` 数组中选择插件。每一项通过 `module` 定位包清单，通过字面量 `import` 指定可类型检查的入口，`options` 为可选参数。以 `npm run cli -- --with-plugins` 启动该列表，编译后可用 `node dist/presentation/main.js --with-plugins`。无参数启动使用 Phase 1 内置装配。[启动入口](../src/presentation/main.ts) · [带 options 的测试组合根](../tests/fixtures/plugin-assembly/code-main.ts)

**方式 B**　在 [plugins.config.json](../plugins.config.json) 中写入插件列表，例如 `{"plugins":[{"module":"@team/example","options":{"label":"demo"}}]}`。运行 `npm run cli -- --config plugins.config.json`，可与 `--script <file>` 或 `--help` 合用。相对路径以配置文件所在目录为基准，包名从该目录解析。宿主先校验整份配置，再按数组顺序加载。`enabled: false` 跳过模块解析和求值。语法或结构有误时打印 `error: invalid plugin config` 并以内置能力启动。

`--with-plugins` 可以放在 `--help` 或 `--script <file>` 前后。紧跟 `--script` 的参数始终作为文件名，文件名为 `--with-plugins` 或 `--config` 时也按此规则处理。以下两种参数错误都会在加载插件和执行脚本前以状态码 1 退出。

| 参数错误 | CLI 输出 |
| --- | --- |
| 重复指定 `--with-plugins` | `error: duplicate option: --with-plugins` |
| 同时指定 `--with-plugins` 和 `--config`，任意顺序 | `error: --with-plugins cannot be used with --config` |

插件默认导出含同步 `activate(ctx, options)` 的对象。两种入口均将各条目的 `options` 对象作为第二个参数传入，省略时为 `undefined`。包清单的 `contributes` 使用 `shapes`、`commands`、`decorators`、`attributes` 四个名称数组，各类缺省为空。插件自身求值或导入依赖失败会得到 `plugin failed to load` 诊断，激活中抛错会得到 `plugin failed to activate` 诊断。[测试插件清单](../tests/fixtures/plugin-assembly/ping/package.json)

## ADR 索引

- [ADR 0001：AttributeHandler 访问契约、冲突裁决与事务回滚](adr/0001-attribute-handler-transaction.md)
- [ADR 0003：box 的 SVG 读回与复合结构](adr/0003-box-readback-and-invariants.md)
- [ADR 0004：modified-star 的保存点和标签顺序](adr/0004-modified-star-save-point.md)

### 成员 C 交付与验收

`box` 包注册 `box`、`box-attributes`、`box-type-label`。`modified-star` 包独立注册 `modified-star`。两个包的默认导出和 `package.json` 清单可用同一条 `AppRuntime.activatePlugin` 路径核验。 [box 插件](../src/plugins/box/) · [modified-star 插件](../src/plugins/modified-star/)

| 验收项 | 命令与证据 |
| --- | --- |
| 插件独立测试 | `node --import tsx --test tests/box-plugin.test.ts tests/modified-star.test.ts` |
| CLI 回放 | `node --import tsx --test tests/member-c-transcript.test.ts`。以代码装配与配置装配分别运行两个成员 C 会话，在同一个临时目录复用命令输入，比较 stdout、stderr、退出码和生成的 SVG。 |
| 兼容性 | `npm run check` 通过 96 项测试、严格类型检查与生产构建，包含禁用新增插件后的 `final` 冻结回归。度量测试覆盖成员 A 的固定快照与当前 `HEAD` 的 Git 文件清单。 |
| 方式 A | 演示提交 `9e071f0` 在新增两个插件包的同时，仅修改既有组合根 `src/presentation/main.ts`。在该分支以 `--with-box` 运行 §6.1，以 `--with-member-c` 运行双标签会话。 [方式 A 提交](https://github.com/BraveBeter/se_lab01/commit/9e071f0baaa90a0fa66d7c27b930adff524969b4) |
| 方式 B | 演示提交 `25e24d5` 在新增相同插件包的同时，仅修改 `plugins.config.json`。默认代码装配保留 Phase 1 行为。 [方式 B 提交](https://github.com/BraveBeter/se_lab01/commit/25e24d5f52ddc177e9d38a58e05ca11c373949ae) |

A、B 接入提交的父提交均为上游 `d3203f1`。逐项检查 `git diff --name-status <提交>^ <提交>`，确认所检路径存在、两份插件源码完全一致，以及内核、渲染器、通用加载器和既有提供者差异为空。两种装配的源码与编译入口分别完成以下比较。

| 会话 | 退出码 | stdout 字节 | stderr 字节 | SVG 字节 |
| --- | ---: | ---: | ---: | ---: |
| Phase 1 §6，禁用新增插件 | 1（含预期报错） | 1077 | 0 | 390 |
| Phase 1 §6.1，仅启用 `box` | 0 | 794 | 0 | 541 |
| 双标签，依次启用 `box`、`modified-star` | 0 | 753 | 0 | 288 |

在仓库根执行 `npm run cli -- --config plugins.config.json --script doc/transcript/phase2-box-star.commands` 可运行方式 B 双标签会话。`npm run build` 后，使用 `node dist/presentation/main.js --config <配置路径>`，将配置中的模块目录指向相对于配置文件的已编译插件目录。

§6.1 版本 B 使用 [命令输入](transcript/phase1-box.commands)、[预期 stdout](transcript/phase1-box.stdout.txt) 和 [预期 SVG](transcript/phase1-box.expected.svg)。双标签会话使用 [命令输入](transcript/phase2-box-star.commands)、[预期 stdout](transcript/phase2-box-star.stdout.txt) 和 [预期 SVG](transcript/phase2-box-star.expected.svg)。

AI 协作核验中，最初拟将插件包的 `main` 指向编译后的 `index.js`。在源码模式用 `createRequire().resolve()` 验证时出现 DEP0128，因为源码目录只有 `index.ts`。去掉冗余字段后，源码目录和编译目录分别按各自的默认索引解析。回放预期保留现有 `tree` 对显式 `stroke=black` 的输出，按真实 CLI 的格式逐字节核验。

完整回归还发现原度量测试将 `HEAD` 的插件数固定为 0。测试改为按 Git 文件清单验证 `HEAD`，保留对 `final` 的固定断言，适用于后续成员继续加入插件。

### 成员 D 命令插件

`stats` 和 `dir` 各有独立的包清单和命令提供者。提供者声明命令名、零参数语法和 `help` 文案。把任一配置条目标为 `"enabled": false` 后，该命令从帮助中消失，调用会得到 `error: unknown command: <name>`。[stats 插件](../src/plugins/stats/index.ts) · [dir 插件](../src/plugins/dir/index.ts) · [配置](../plugins.config.json)

`stats` 从 `Editor.viewDocument().children` 按当前子节点顺序深度优先遍历。容器计入 `containers`，并继续访问其子节点，因此 `box` 内的矩形和文字各自计数。叶子类型按首次出现顺序输出，`total` 为叶子总数。空画布输出 `(total 0, containers 0)`。

| 适配器模式角色 | 在 `dir` 中的职责 |
| --- | --- |
| 客户端 `DirCommand` | 通过目录接口取数，分组排序，生成输出行。 |
| 目标接口 `DirectoryAccess` | `currentDirectory()` 返回工作目录，`list(path)` 返回直接子项的名称和种类。 |
| 适配器 `NodeDirectoryAccess` | 调用 Node API，将 `Dirent` 转换成 `DirectoryEntry`。插件激活时向命令提供者注入此实例，测试时可注入替身。 |
| 被适配者 | Node 的 `process.cwd()` 和 `fs.promises.readdir(path, { withFileTypes: true })`。 |

`dir` 以 CLI 进程的工作目录为准，启动后即可使用。先列目录（`[DIR]`），再列普通文件（`[FILE]`），最后列符号链接和其他特殊项（`[OTHER]`）。各标记和名称之间有两个空格。每组按原始名称的 UTF-16 码元升序排列。隐藏项照常显示，跳过 `.` 与 `..`，符号链接只显示自身。名称含回车或换行时用 JSON 字符串形式显示，以保证每项占一行。[目录访问接口与 Node 适配器](../src/plugins/dir/DirectoryAccess.ts)

空目录输出 `(empty directory)`。目录读取失败时输出 `error: cannot read directory: <path>`，若进程连当前绝对路径也无法取得，目标显示为 `.`。两条命令均在编辑事务之外执行。测试在同时存在可撤销、可重做编辑时检查文档、保存点和两侧历史。[dir 测试](../tests/dir-plugin.test.ts) · [stats 测试](../tests/stats-plugin.test.ts)

执行 `node --import tsx --test tests/command-plugins-cli.test.ts` 可复现双装配比较。两次使用同一固定工作目录，命令输入、stdout 捕获和读写的 SVG 均位于该目录之外。测试比对预期输出、两次 stdout 和 stderr 的字节、退出码及生成的 SVG，并验证分别禁用两条命令时的帮助和诊断。[输入会话](transcript/phase2-commands.commands) · [预期输出](transcript/phase2-commands.stdout.txt) · [双装配测试](../tests/command-plugins-cli.test.ts)

联调时发现成员 C 的双标签回放直接读取全组配置，新增命令后两边实际加载的插件集合会不同。该回放改为按场景显式列出 `box` 或 `box` 与 `modified-star`，四插件组合则由上述命令会话验证。[box 与树标签回放测试](../tests/member-c-transcript.test.ts)

## Phase 1 → Phase 2 架构与度量对比（迭代总结）

对照上文 Phase 1 依赖图与 Phase 2 依赖图，重构将原先集中在 `CommandParser` 与 `ShapeFactory` 的两处硬编码分派彻底抽象为四类受约束扩展点，并引入装配层实现默认内置能力与外部插件的统一注册：

| 对比维度 | Phase 1（`final` · `e422167`） | Phase 2（当前 `main` · `692baa0`） |
| --- | --- | --- |
| 图形与命令分派 | `ShapeFactory` 枚举 6 种图形，`CommandParser` 枚举 19 条命令 | 内核仅依赖 `ShapeProvider` / `CommandProvider` 接口，内置项经 `BuiltinPlugin` 注册 |
| 新增复合图形与属性语义 | 需修改内核图形工厂与 `set` 白名单 | `box` 插件注册 `ShapeProvider` + `AttributeHandler` + `TreeDecorator`，内核改动为 0 |
| 树行尾标注 | `TreeFormatter` 固定格式，无法无侵入追加状态标签 | `TreeDecorator` + `EditorEvent` 支撑 `(box)` 与 `modified-star` 并存且互不感知 |
| 新增查询/环境命令 | 需修改命令解析器与帮助列表 | `stats` 与 `dir`（配 `DirectoryAccess` 适配器）独立注册命令与 `help` 文案 |
| 插件装配方式 | 仅固定静态入口 | 同时支持代码装配（`--with-plugins`）与配置装配（`--config plugins.config.json`），共享清单核对与暂存回滚 |
| VSCode 扩展 | 无 | 独立子项目 `vscode-extension/`，提供 `.svg` 文件 `[]` 标记与原生 Outline 导航，度量上与 CLI 隔离 |

脚本自动生成的 `final..692baa0` 度量汇总如下（明细见 [docs/metrics/README.md](../docs/metrics/README.md) 与 [docs/metrics/file-inventory.md](../docs/metrics/file-inventory.md)）：

| 类别 | 基线文件 → 目标文件 | 基线行数 → 目标行数 | 基线 CC → 目标 CC |
| --- | ---: | ---: | ---: |
| 内核 (Kernel) | 41 → 53 (+12) | 1438 → 2313 (+875) | 411 → 590 (+179) |
| 装配处 (Assembly) | 1 → 14 (+13) | 7 → 864 (+857) | 1 → 208 (+207) |
| 插件 (Plugins) | 0 → 6 (+6) | 0 → 366 (+366) | 0 → 89 (+89) |
| **CLI 合计** | **42 → 73 (+31)** | **1445 → 3543 (+2098)** | **412 → 887 (+475)** |
| VSCode 扩展（独立统计） | 0 → 12 | 0 → 1316 | 0 → 186 |

## Phase 2 过程记录与一致性自查

### 过程记录（AI 协作核验与修正）

| 核验项 | 发现的问题 | 修正措施 |
| --- | --- | --- |
| 冻结基线与帮助顺序 | 迁移 19 条命令到 `BuiltinPlugin` 时，`help` 最初排在 `undo`/`redo` 之前，Phase 1 字节比对在 `help` 与 `all-commands` 场景第 1111 / 2557 字节报错 | 调整 `BuiltinPlugin` 注册顺序为 `undo`、`redo` 后接 `help`，恢复与 `final` 逐字节一致 |
| 隔离运行时仓储注入 | 测试中构造 `MemoryRepository` 时传入了另一个 `AppRuntime` 的 `codec`，导致自定义 `ShapeProvider` 读回退化为 `rect` | 让自定义 `SvgRepository` 绑定同一 `AppRuntime.codec`，并补充 `AppRuntime` 隔离测试核验互不串扰 |
| 同父级重排 vs 保护子部件 | `SvgDocument.bringFront`/`sendBack` 原实现先 `detach` 再插回，会误触发 `Group.remove` 中的 `assertCanDetach` | 在 `Group.add` 对同父级重排采用列表原地移动，`SvgDocument.bringFront`/`sendBack` 直接调用 `parent.add`，保留 `delete`/`addto`/`group` 拦截 |
| 重叠暂存事务原子性 | `PluginRegistry.beginStaging().commit` 若逐类写入后半途遇到后类重名，可能留下前几类已写入状态 | 在 `commit` 写入任何注册表前先对四类暂存项统一执行 `has(category, name)` 预校验 |
| 代码度量词法与类方法识别 | 初始 `MetricsAnalyzer` 中模板插值未递增 `braceDepth`、方法检测遗漏前置 `}` 且 `import type`/纯导出文件被计为 CC=1 | 修正 `scanTemplateSegment` 大括号配对、`isClassMemberStart` 允许 `}` 前驱并跳过顶层 `import`/`export` 重导出，经 [metrics.test.ts](../tests/metrics.test.ts) 回归验证 |

### 一致性自查与质量保证

- **Phase 1 字节回归**：`tests/phase1-baseline.test.ts` 从独立检出的 `e422167`（`final`）录制 `--help`、REPL、`phase1-session`、`all-commands`、`error-script` 原始 `stdout`/`stderr`/退出码/生成 SVG 及 `DemoBuilder` 产物，迁移及合入全部插件后在默认内置装配下零字节差异通过（关闭了任何候选输出自动覆盖基线的路径）。
- **静态依赖与分派检查**：73 个 CLI 源文件（`53` 个内核 + `14` 个装配处 + `6` 个插件）、251 条内部相对导入依赖方向 0 违规（0 跨插件依赖）；`ShapeFactory.ts` 零具体图形导入；`CommandParser.ts` 零具体命令导入；`src/assembly/loader/` 零硬编码插件导入或分支；`src/plugins/*` 仅导入公开出口 `src/extension/index.ts`。
- **完整验证与度量产出**：根目录 `npm run check`（严格 TypeScript 检查 + **107/107** 项自动化测试 + 生产构建）全通过；`vscode-extension/` 下 `npm ci && npm run compile && npm test`（**26/26** 项单元测试）全通过；`npm run metrics` 已从 Git 历史（`final..692baa0`）刷新 `docs/metrics/` 报告与文件职责清单。
