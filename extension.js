const v = require("vscode"),
  fs = require("fs"),
  crypto = require("crypto");
exports.activate = (context) => {
  const panels = new Map();
  const state = context.globalState;
  const prefix = "inkgrid.draft.";
  let serial = state.get("inkgrid.serial", 0);
  const titleFor = (id) =>
    id === "board"
      ? "方格画板"
      : "InkGrid · 画板 " + id.slice(prefix.length).split(".")[0];
  const register = (id, fn) =>
    context.subscriptions.push(v.commands.registerCommand(id, fn));
  register("inkgrid.open", () => openBoard("board"));
  register("inkgrid.newBoard", () => {
    const n = ++serial;
    const id = prefix + n + "." + crypto.randomUUID();
    openBoard(id);
    return state.update("inkgrid.serial", n);
  });
  register("inkgrid.drafts", async () => {
    const ids = state
      .keys()
      .filter((k) => k.startsWith(prefix) && state.get(k)?.items?.length);
    const options = [...new Set([...panels.keys(), ...ids, "board"])].map(
      (id) => {
        const draft = state.get(id);
        const count = draft?.items?.length || 0;
        return {
          id,
          label: titleFor(id),
          description: (panels.has(id) ? "已打开 · " : "") + count + " 个对象",
          detail: draft?.items
            ?.find((item) => item.t === "text")
            ?.label?.slice(0, 60),
        };
      },
    );
    const pick = await v.window.showQuickPick(options, {
      title: "InkGrid · 打开草稿",
      placeHolder: "选择画板，或搜索画板上的文字",
      matchOnDetail: true,
    });
    if (pick) openBoard(pick.id);
  });
  function openBoard(id) {
    const existing = panels.get(id);
    if (existing) return existing.reveal();
    const root = context.extensionUri;
    const p = v.window.createWebviewPanel(
      "inkgrid",
      titleFor(id),
      v.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [root],
      },
    );
    panels.set(id, p);
    p.iconPath = v.Uri.joinPath(root, "icon.png");
    p.onDidDispose(() => panels.delete(id));
    const w = p.webview,
      uri = (n) => w.asWebviewUri(v.Uri.joinPath(root, n)).toString();
    const html = fs.readFileSync(__dirname + "/index.html", "utf8");
    w.onDidReceiveMessage(async (m) => {
      try {
        if (m.type === "clipTooLarge")
          return v.window.showWarningMessage(
            "选区太大，请分批复制。原图形已保留。",
          );
        if (m.type === "invalid")
          return v.window.showErrorMessage("画稿格式错误，已保留当前画板");
        if (m.type === "ready")
          return w.postMessage({
            type: "restore",
            data: state.get(id),
          });
        if (m.type === "draft")
          return await state.update(
            id,
            id !== "board" && !m.data.items.length ? undefined : m.data,
          );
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
  }
};
