# 小红书图文自动化运营 · 学员版

**侯子猎人 · v0.2.0**　从一张自己的实拍，到一份排好顺序、可以自己审稿的图文发布包。

[下载完整 ZIP](https://github.com/houzi1234/xhs-image-workflow/archive/refs/heads/main.zip)　·　[打开练习稿](examples/note.json)　·　[使用范围与平台规则](#使用范围与平台规则)

这是独立教学项目，与小红书官方无隶属关系。自动化用于整理文件、拼版、分层和备稿。**账号由你自己操作，最后一步由你本人确认发布。** 项目不会登录平台、采集笔记、代发内容或自动互动。

## 新增 · Obsidian 空白图文工作台

**[查看工作台上手指南](学员工作台/00-开始使用.md)**　·　[查看本地插件源码](学员工作台/.obsidian/plugins/hzlr-student-board/main.js)

下载完整 ZIP 并解压。用 Obsidian 桌面版 1.6 或以上单独打开 **学员工作台** 文件夹，查看「00-开始使用」。确认信任插件后，在这个新库的第三方插件设置里启用「侯子猎人 · 图文工作台（学员版）」。无需把任何文件复制到你的现有库。

| 在工作台上 | 你可以做什么 |
| --- | --- |
| 建稿 | 普通笔记 001、模板笔记 T001、商单 S001 分开编号 |
| 管理 | 看封面、筛选分类和状态，搜索正文、编号及提示词 |
| 排图 | 导入本地图片，拖拽或点箭头调整顺序，逐图提示词随图移动 |
| 备稿 | 待发布稿导出 note.json，交给下方发布准备模块。确认发布后手动登记日期和作品链接 |

这个库默认没有稿件。四个基础模块仍可独立使用。图文工作台不接飞书、二维码或账号。请勿向公共仓库提交私人材料。

从项目根目录运行下面的命令可整理普通笔记 001 的首次导出。重复操作请替换成新清单名和未使用的输出目录。

```sh
python3 -B .agents/skills/hzlr-xhs-publish/scripts/prepare.py "学员工作台/图文稿件/001/note.json" work/ready-001
```

## 第一次用基础工具，从这里开始

1. 点上面的「下载完整 ZIP」，解压到一个新文件夹。也可以在 GitHub 点 **Code → Download ZIP**。保留整个项目，技能放在隐藏目录 `.agents/skills/` 中。
2. **先试拼版**。用电脑浏览器打开解压后的 `tools/layout.html`，选择两张自己的横图做实拍对照，或选择三张横图做合览，下载 3:4 的 PNG。无需账号或安装软件。请使用有权处理的素材，保留原文件。
3. **再试备稿**。在能读取本地文件的 Codex 中打开解压后的项目根目录，把下面这句话发给它。需要 Python 3.9 或以上版本。没有生图模型也可以做这个练习。

> 只用当前项目的学员版。请读 .agents/skills/hzlr-xhs-publish/SKILL.md，用 examples/note.json 练习备稿，输出到 work/ready。检查配图和清单，不登录、不发布。

运行成功后，打开 `work/ready/`。**发布稿.txt** 里第一行是标题，正文和话题在后面。**images/** 里有两张按顺序编号的图片。**发布核对清单.md** 供自己逐项确认。第二次练习请用新目录，比如 `work/ready-02`。

<table>
<tr><td align="center"><img src="examples/images/pair.png" alt="双图上下等高对照，整幅三比四" width="280"></td><td align="center"><img src="examples/images/trio.png" alt="三幅横图等高排列，间隔窄缝" width="280"></td></tr>
<tr><td align="center">实拍与效果 · 上下对照</td><td align="center">三款横版模板 · 合览封面</td></tr>
</table>

这两张是练习用的版式示意图。请用自己的素材和真实经验重新创作，避免把练习稿直接发到平台。

## 想做什么，就打开对应模块

| 模块 | 你提供 | 你会拿到 |
| --- | --- | --- |
| [图文 AI 二创](.agents/skills/hzlr-ecom-photo-style-transfer/SKILL.md) | 参考画风和有权改编的实拍 | 逐图提示词、样张检查方法和笔记草稿。有图像模型时可制作效果图 |
| [小红书图文发布准备](.agents/skills/hzlr-xhs-publish/SKILL.md) | 审过的文案与 PNG / JPEG 配图 | 编号图片、可复制文本、人工核对清单 |
| [图片分层](.agents/skills/hzlr-image-to-psd/SKILL.md) | 原图和黑白蒙版，或一组已对齐的透明 PNG | 分层 PSD 或单页 PPTX。图片层可移动，文字不能直接改 |
| [笔记模板](.agents/skills/hzlr-xhs-template-note/SKILL.md) | 使用场景、模板款式、实际文件规格 | 合览和单款的顺序、选款说明、可套用的笔记结构与示例 |

### 可以直接复制给助手

- **我想做一篇普通图文**　“用图文 AI 二创。第一张只看画风，第二张是我拍的咖啡杯。先拆画法，再用我的照片试一张，保留杯柄和真实颜色。先给我看样张和完整提示词。”
- **我在做年会模板**　“用笔记模板。把这三款横图排成一张 3:4 合览，后面保留三张单款。按公司名长短给选款建议，目前只有预览图。”
- **我要交付文件**　“用图片分层。检查底图和透明商品层，导出 PSD 和 PPTX，回读每层名称，告诉我哪些能移动。”
- **我已经审完稿**　“用图文发布准备。把这组图片按我选的顺序备稿。来源、客户资料和内部提示词不要进入公开文案。最后我自己发。”

四个模块按项目放置，无需复制到个人技能目录。若列表没有显示，直接让助手读取上表指向的 SKILL.md。已有同名技能时请指定当前项目路径。无需 Obsidian、飞书、手机调试或其他人的账号配置。图像模型需自行准备，可能产生费用。给模型的输入按相应服务的数据规则处理。

## 换成自己的内容

把练习稿复制到 `work/我的笔记/note.json`，把自己的图片放在同级 `images/` 目录。先把 `rights_confirmed` 改成 `false`，只在核实本次使用权后改回 `true`。不要沿用示例对授权的判断。

| 字段 | 怎样填 |
| --- | --- |
| `title`、`body` | 真实标题与正文。请自行核实体验、商品信息和承诺 |
| `tags` | 每个话题单独填写，不带井号。没有就填 `[]` |
| `images` | 按发布顺序写相对路径，首张用作封面。只选待展示的图片 |
| `ai_generated` | 根据图文实际制作过程填 `true` 或 `false`。不会替你勾选平台标识 |
| `rights_confirmed` | 作者确认处理和发布权限后才可为 `true`。脚本无法判断你是否持有许可 |

### 不用助手也能备稿

在解压后的项目根目录打开终端。macOS 或 Linux 使用下面的命令，Windows 已安装 Python 时可把 `python3` 换成 `py -3`。本步骤只用 Python 标准库。

```sh
python3 -B .agents/skills/hzlr-xhs-publish/scripts/prepare.py examples/note.json work/ready
```

如果提示“目录已存在”，换一个输出名，已有成品会保留。提示找不到图片时，从 note.json 所在目录检查文件名和后缀。脚本不转码，原照片定位等元数据可能随文件保留，请另行核对隐私。

### 选做练习 · 导出分层文件

只有这一步需要 Node.js 22.12+ 和 npm。首次安装依赖需要联网。进入项目根目录，依次执行下面三行。练习用的黑白蒙版选中了示意图的排版区域，不放入发布稿。

```sh
cd .agents/skills/hzlr-image-to-psd
npm ci --ignore-scripts
node scripts/compose_layers.cjs --image ../../../examples/images/pair.png --mask ../../../examples/images/mask.png --output ../../../work/demo-layout --format both
```

打开 `work/demo-layout.psd` 和 `work/demo-layout.pptx`，试着隐藏上层。白色选区会被单独拆出，底图对应位置留空。需要完整背景时，请准备独立背景和透明主体层。不会从平面图片自动还原字体、原设计文件或被遮挡区域。

## 使用范围与平台规则

- 本项目提供的原创代码、说明和示例允许下载、复制到本地及运行练习。未附通用开源许可。如需再分发或打包销售，请先联系作者确认授权。第三方依赖遵循各自许可。
- 使用自己的素材，或取得符合用途的授权。参考画风时保留自己的表达，尊重署名、肖像、字体、商标与 AI 标识。能使用一张图片不等于能够把它作为可编辑模板出售。
- 本人审核真实内容、账号、图片顺序、商业合作披露和可见范围。按规定主动声明生成合成内容并使用平台标识功能。不要把脚本接入无人值守代发或虚假互动。
- 私人素材只放在项目外或 `work/`，请勿推送到公开仓库。报告问题时可提供操作系统、版本、复现步骤和脱敏错误提示，勿提交账号、登录二维码、密钥、客户文件或原始日志。

参考资料 · [GitHub 使用政策](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies) · [GitHub 社区准则](https://docs.github.com/en/site-policy/github-terms/github-community-guidelines) · [小红书治理公告（薯管家，澎湃新闻转载）](https://www.thepaper.cn/newsDetail_forward_32741496) · [人工智能生成合成内容标识办法](https://www.cac.gov.cn/2025-03/14/c_1743654684782215.htm)
