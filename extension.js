const v = require("vscode"),
  fs = require("fs"),
  crypto = require("crypto");
exports.activate = (context) => {
  let panel;
  context.subscriptions.push(
    v.commands.registerCommand("inkgrid.open", () => {
      if (panel) return panel.reveal();
      const root = context.extensionUri;
      const p = (panel = v.window.createWebviewPanel(
        "inkgrid",
        "方格画板",
        v.ViewColumn.Active,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [root],
        },
      ));
      p.onDidDispose(() => (panel = undefined));
      const w = p.webview,
        uri = (n) => w.asWebviewUri(v.Uri.joinPath(root, n)).toString();
      const html = fs.readFileSync(__dirname + "/index.html", "utf8");
      w.onDidReceiveMessage(async (m) => {
        try {
          if (m.type === "invalid")
            return v.window.showErrorMessage("画稿格式错误，已保留当前画板");
          if (m.type === "ready")
            return w.postMessage({
              type: "restore",
              data: context.globalState.get("board"),
            });
          if (m.type === "draft")
            return await context.globalState.update("board", m.data);
          if (m.type === "clear") {
            if (
              await v.window.showWarningMessage(
                "清空画板上的全部图形？",
                { modal: true },
                "清空",
              )
            )
              w.postMessage({ type: "clear" });
            return;
          }
          const filters = { "InkGrid 画稿": ["inkgrid"] };
          if (m.type === "open") {
            const paths = await v.window.showOpenDialog({
              filters,
              canSelectMany: false,
            });
            if (paths) {
              const bytes = await v.workspace.fs.readFile(paths[0]);
              if (bytes.length > 32e6) throw Error("画稿超过 32 MB");
              w.postMessage({
                type: "load",
                data: JSON.parse(Buffer.from(bytes).toString()),
              });
            }
            return;
          }
          if (m.type === "save" || m.type === "png") {
            const png = m.type === "png";
            const path = await v.window.showSaveDialog({
              filters: png ? { PNG: ["png"] } : filters,
            });
            if (path) {
              await v.workspace.fs.writeFile(
                path,
                png
                  ? Buffer.from(m.data, "base64")
                  : Buffer.from(JSON.stringify(m.data)),
              );
              v.window.showInformationMessage("已保存 " + path.fsPath);
            }
          }
        } catch (e) {
          v.window.showErrorMessage("画板操作失败 · " + e.message);
        }
      });
      w.html = html
        .replaceAll("NONCE", crypto.randomBytes(16).toString("hex"))
        .replaceAll("SOURCE", w.cspSource)
        .replace("board.js", () => uri("board.js"));
    }),
  );
};
