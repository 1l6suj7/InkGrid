# InkGrid · 方格画板

在 VS Code 里随手画图、推导公式、梳理算法。滚动滚轮缩放，按住鼠标中键（滚轮）拖动画布。支持框选移动和 PNG 导出。

Sketch diagrams, work through equations and trace algorithms in VS Code. Scroll to zoom, hold the middle mouse button and drag to pan, move selected objects and export PNGs.

[下载安装包 · Download VSIX](https://github.com/1l6suj7/InkGrid/releases/latest) · [English guide](#english)

点击工具栏的文件夹按钮，打开发布页附带的 sine.inkgrid，即可编辑下面的示例。

![InkGrid 画板中的单位圆和正弦曲线](preview.png)

在 VS Code 中按 Ctrl+Shift+P，搜索「InkGrid: 打开画板」。也可以按 Ctrl+Alt+Shift+D，macOS 使用 Cmd+Option+Shift+D。

## 新建画板

点击编辑器右上角的铅笔图标，或在标签页右键菜单、文件 → 新建文件… 中选择「新建 InkGrid 画板」。每次新建都会打开独立的空白标签页。快捷键仍打开主画板。

## 绘图

- P 画笔，E 整笔擦除，T 文字。输入文字后按回车确认，Esc 取消。用选择工具双击文字可以修改。
- L 直线，A 箭头，R 矩形，O 椭圆。按住 Shift 可画正方形、正圆，或将直线和箭头限制在 45° 的倍数。工具栏另有圆角矩形和菱形。
- 点击 8 个常用色块快速换色，或点击彩色圆环自定义颜色。数字设置线宽。油漆桶切换实心填充。选中图形后也可调整样式。
- 滚轮以指针为中心缩放。空格加左键、中键、右键或 H 手形工具可拖动画布。F 显示全部内容，G 切换网格，点击缩放百分比恢复 100%。

## 缩放、旋转与翻转

拖动选框四角改变图形大小，按住 Shift 拖角保持比例。拖边中间的方块只调整宽度或高度。Esc 取消，Ctrl+Z 撤销。滚轮只缩放画布视图。

按 V 选中或框选图形，拖动选框外的圆形手柄自由旋转。按住 Shift 以 15° 为步长旋转，Esc 取消。右键单击选区可顺时针或逆时针旋转 90°、旋转 180°、水平或垂直翻转。右键拖动仍可平移画布。

## 选择与保存

按 V 后点击笔画或轮廓选中，拖动空白处框选与选框相交的图形（按外接矩形判断）。Shift 加选，拖动选框内部任意位置即可整体移动。Delete 删除，Ctrl+A 全选，Ctrl+D 复制一份，Ctrl+C/X/V 通过系统剪贴板复制、剪切和粘贴可编辑图形。可在不同画板和 VS Code 窗口之间使用，两个窗口都需要 InkGrid 1.2.4 或更高版本。跨画板粘贴会把图形放到当前视图中央。Ctrl+Z 撤销，Ctrl+Y 重做。

每张有内容的画板都会在当前 VS Code 配置中独立保存草稿。关掉标签后，在命令面板运行「InkGrid: 打开草稿」找回。点击软盘另存为 .inkgrid 文件，点击文件夹打开画稿，会替换当前内容，可撤销。建议重要画稿单独保存。图片按钮将全部内容导出为深色背景的 PNG，不含网格和选框。清空前会请你确认。

图标来自 Lucide，许可见 LUCIDE-LICENSE.txt。


## English

Open **InkGrid** from the Command Palette or press **Ctrl+Alt+Shift+D** (macOS **Cmd+Option+Shift+D**). The toolbar is in Chinese.

Choose one of eight swatches or click the rainbow ring for a custom color. Select objects first to recolor them together.

Sketch with **P**, erase a whole stroke with **E**, or add text with **T**. Use **L**, **A**, **R** and **O** for lines, arrows, rectangles and ellipses. Hold Shift to constrain proportions or snap angles to 45° increments.

Scroll to zoom at the pointer. Drag with Space or the middle mouse button to pan. Press **V** and drag across objects to select them by their bounding boxes. Drag anywhere inside the selection box to move the group. Press **F** to fit the drawing or **G** to toggle the grid.

Use Ctrl+C, Ctrl+X and Ctrl+V to transfer editable selections between InkGrid boards or VS Code windows through the system clipboard (InkGrid 1.2.4+ in both). Pasting into another board centers the selection in the current view. The clipboard holds InkGrid data as text, not an image.

Drag a corner to resize or hold Shift to keep proportions. Drag a side handle to adjust width or height. Press Esc to cancel. Drag the circular handle on a selection to rotate it. Hold Shift to snap to 15° increments or press Esc to cancel. Right-click the selection to rotate by 90° or 180°, or flip horizontally or vertically. Right-drag to pan.

Click the pencil in the editor toolbar, right-click an editor tab or use File → New File… and select 新建 InkGrid 画板. Each new tab opens a blank board. Use InkGrid: 打开草稿 to reopen saved drafts. The keyboard shortcut opens the main board. Use the disk button to save separate editable `.inkgrid` files. Open the included `sine.inkgrid` example with the folder button. The image button exports the whole drawing to a dark PNG without grid lines.

## Development

Use Node.js 22 with Edge on Windows or Chrome elsewhere. Run `npm ci`, `npm test` and `npm run package`. Open the project in VS Code and press F5 to launch an isolated extension development window. 

MIT. Toolbar icons are from Lucide. See LUCIDE-LICENSE.txt.







