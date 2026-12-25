# 学员版回归测试

学员直接使用下载包，不需要安装这些开发依赖。开发者可在干净的项目根目录使用 Node.js 22 或 24 运行。

~~~sh
npm install --no-save --no-package-lock --ignore-scripts jsdom@26.1.0 yaml@2.8.1 qrcode@1.5.4 pngjs@5.0.0 jsqr@1.4.0 esbuild@0.25.12 dijkstrajs@1.0.3
node tests/workflow.cjs
~~~

测试使用随包插件、临时库和模拟的 Obsidian、USB、飞书、剪贴板及状态回执。二维码用真实 PNG 生成、解码并再次读取。测试不调用设备、网络或真实发布账号。修改示例或依赖后运行以下命令重建离线文件，连同源码和许可说明一起提交。

~~~sh
node tools/build-offline.cjs
node tests/workflow.cjs
~~~

## 真机复核

1. 另解压一份空白学员库，在可信电脑启用学员版插件，载入 P001，检查首屏保存操作和两张示例图。
2. 用测试手机确认设备，只授权传图。核对手机文件与 examples/images/pair.png、trio.png 内容一致。再传一次应复用原相册。
3. 在小红书选择该 HZLR 相册，核对绿色在前、棕色在后，进入编辑页后退出。不要点「发布笔记」或「存草稿」。回到插件标记练习完成，已发布计数应保持为零。
4. 另测「导出文件夹」，核对两张编号原图、标题和正文与话题。真实扫码需另有出码服务和专用测试稿，不能把离线通过视为平台回执。
