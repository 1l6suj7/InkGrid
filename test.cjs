const { chromium } = require("playwright-core"),
  assert = require("assert"),
  fs = require("fs");
(async () => {
  const b = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
  });
  try {
    const context = await b.newContext({
      viewport: { width: 980, height: 650 },
    });
    const p = await context.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text());
    });
    await p.addInitScript(() => {
      window.posts = [];
      window.acquireVsCodeApi = () => ({
        postMessage: (m) => posts.push(structuredClone(m)),
      });
    });
    await p.goto(
      require("url").pathToFileURL(process.cwd() + "/index.html").href,
    );
    const check = async (n) =>
      assert.equal(await p.evaluate(() => items.length), n);
    const drag = async (x, y, u, v, button = "left") => {
      await p.mouse.move(x, y);
      await p.mouse.down({ button });
      await p.mouse.move(u, v, { steps: 10 });
      await p.mouse.up({ button });
    };
    await drag(100, 120, 230, 300);
    assert(await p.evaluate(() => tool === "pen" && !selected.size));
    const checkNewSelection = async () =>
      assert(
        await p.evaluate(
          () =>
            tool === "select" &&
            selected.size === 1 &&
            selected.has(items.at(-1)),
        ),
      );
    await p.click("#rect");
    await p.mouse.click(360, 200);
    await check(1);
    assert(await p.evaluate(() => tool === "rect" && !selected.size));
    await drag(310, 200, 410, 350);
    await check(2);
    await checkNewSelection();
    await drag(360, 275, 390, 295);
    assert.deepEqual(await p.evaluate(() => items[1].p[0]), [340, 220]);
    await p.keyboard.press("Control+z");
    await checkNewSelection();
    await drag(54, 99, 480, 400);
    assert.equal(await p.evaluate(() => selected.size), 2);
    await drag(270, 230, 310, 250);
    assert.deepEqual(await p.evaluate(() => items[0].p[0]), [140, 140]);
    assert.deepEqual(await p.evaluate(() => items[1].p[0]), [350, 220]);
    await p.keyboard.press("Control+z");
    assert.deepEqual(await p.evaluate(() => items[1].p[0]), [310, 200]);
    const selectedIndices = () =>
      p.evaluate(() =>
        [...selected].map((s) => items.indexOf(s)).sort((a, b) => a - b),
      );
    assert.deepEqual(await selectedIndices(), [0, 1]);
    await p.keyboard.press("Control+y");
    assert.deepEqual(await selectedIndices(), [0, 1]);
    await p.keyboard.press("Control+d");
    await check(4);
    await p.keyboard.press("Delete");
    await check(2);
    await p.keyboard.press("Control+z");
    assert.deepEqual(await selectedIndices(), [2, 3]);
    await p.keyboard.press("Control+z");
    assert.deepEqual(await selectedIndices(), [0, 1]);
    await p.keyboard.press("Control+y");
    assert.deepEqual(await selectedIndices(), [2, 3]);
    await p.keyboard.press("Control+y");
    assert.deepEqual(await selectedIndices(), []);
    await drag(350, 250, 370, 260);
    assert.deepEqual(await selectedIndices(), [1]);
    await p.click("#undo");
    assert.deepEqual(await selectedIndices(), [1]);
    await p.mouse.move(300, 300);
    await p.mouse.wheel(0, -200);
    await p.waitForTimeout(150);
    assert(
      await p.evaluate(() => z > 1 && Math.abs((300 - x) / z - 300) < 0.001),
    );
    const old = await p.evaluate(() => x);
    await drag(500, 200, 550, 250, "middle");
    assert(Math.abs((await p.evaluate(() => x)) - old - 50) < 0.01);
    for (const t of ["ellipse", "line", "arrow", "diamond", "round"]) {
      await p.click("#" + t);
      await drag(500, 200, 730, 400);
      await checkNewSelection();
    }
    await p.click("#text");
    await p.mouse.click(480, 510);
    await p.keyboard.type("InkGrid");
    await p.keyboard.press("Enter");
    await check(8);
    await p.click("#save");
    await p.click("#png");
    assert(
      await p.evaluate(() =>
        posts.some((m) => m.type === "png" && m.data.startsWith("iVBOR")),
      ),
    );
    await p.click("#eraser");
    await p.mouse.click(490, 519);
    await check(7);
    await p.evaluate(() =>
      window.postMessage(
        { type: "load", data: posts.find((m) => m.type === "save").data },
        "*",
      ),
    );
    await p.waitForTimeout(100);
    await check(8);
    assert.equal(await p.locator("#palette button").count(), 8);
    await p.click('#palette button[value="#ff7474"]');
    await p.click("#pen");
    await drag(100, 220, 160, 290);
    assert.equal(await p.evaluate(() => items.at(-1).color), "#ff7474");
    await p.keyboard.press("Control+a");
    await p.click('#palette button[value="#ffdf69"]');
    assert(await p.evaluate(() => items.every((s) => s.color === "#ffdf69")));
    await p.keyboard.press("Control+z");
    assert.equal(await p.evaluate(() => items.at(-1).color), "#ff7474");
    await p.locator("#color").fill("#abccdd");
    assert.equal(await p.locator('#palette [aria-pressed="true"]').count(), 0);
    await p.reload();
    await p.click("#rect");
    await drag(300, 250, 500, 350);
    await checkNewSelection();
    const contextAt = async (x, y) => p.mouse.click(x, y, { button: "right" });
    await contextAt(410, 330);
    await p.click('[data-angle="90"]', { timeout: 3000 });
    assert(
      await p.evaluate(() => hit([350, 240]) === items[0] && !hit([300, 280])),
    );
    await drag(350, 240, 370, 260);
    assert(await p.evaluate(() => hit([370, 260]) === items[0]));
    const handle = await p.evaluate(() => selectionFrame().handle);
    await p.keyboard.down("Shift");
    await drag(...handle, 530, 211);
    await p.keyboard.up("Shift");
    assert(
      await p.evaluate(
        () => Math.abs(items[0].matrix[0] + Math.SQRT1_2) < 1e-6,
      ),
    );
    await p.click("#text");
    await p.mouse.click(550, 350);
    await p.keyboard.type("InkGrid");
    await p.keyboard.press("Enter");
    await p.keyboard.press("Control+a");
    const beforeFlip = await p.evaluate(() => snapshot());
    await contextAt(460, 330);
    await p.click('[data-flip="x"]', { timeout: 3000 });
    assert(
      await p.evaluate(() => items[1].matrix[0] === -1 && selected.size === 2),
    );
    await p.keyboard.press("Control+z");
    assert.equal(await p.evaluate(() => snapshot()), beforeFlip);
    assert.deepEqual(await selectedIndices(), [0, 1]);
    await p.keyboard.press("Control+y");
    assert.deepEqual(await selectedIndices(), [0, 1]);
    await contextAt(460, 330);
    await p.click('[data-flip="y"]', { timeout: 3000 });
    assert(await p.evaluate(() => items[1].matrix[3] === -1));
    const selectionRect = () => p.evaluate(() => selectionFrame().rect);
    const frame = await selectionRect();
    await drag(frame[2], frame[3], frame[2] + 70, frame[3] + 40);
    const resized = await selectionRect();
    assert(
      Math.abs(resized[0] - frame[0]) < 0.01 &&
        Math.abs(resized[1] - frame[1]) < 0.01,
    );
    assert(
      Math.abs(resized[2] - frame[2] - 70) < 1 &&
        Math.abs(resized[3] - frame[3] - 40) < 1,
    );
    const saved = await p.evaluate(() => snapshot());
    await p.click("#save");
    await p.click("#png");
    await p.keyboard.press("Delete");
    await check(0);
    await p.evaluate(() =>
      window.postMessage(
        { type: "load", data: posts.find((m) => m.type === "save").data },
        "*",
      ),
    );
    await p.waitForFunction(() => items.length === 2);
    assert.equal(await p.evaluate(() => snapshot()), saved);
    assert(
      await p.evaluate(() =>
        posts.some((m) => m.type === "png" && m.data.startsWith("iVBOR")),
      ),
    );
    const origin = await p.evaluate(() => x);
    await drag(200, 230, 300, 280, "right");
    assert(
      await p.evaluate(
        (old) =>
          Math.abs(x - old - 100) < 0.01 &&
          document.getElementById("transformMenu").hidden,
        origin,
      ),
    );
    await p.reload();
    await p.click("#rect");
    await drag(200, 200, 400, 300);
    const original = await selectionRect();
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1]) {
        if (!i && !j) continue;
        const px = 300 + 107.5 * i,
          py = 250 + 57.5 * j;
        await drag(px, py, px + 20 * i, py + 14 * j);
        const expected = [
          192.5 + (i < 0 ? -20 : 0),
          192.5 + (j < 0 ? -14 : 0),
          407.5 + (i > 0 ? 20 : 0),
          307.5 + (j > 0 ? 14 : 0),
        ];
        assert(
          (await selectionRect()).every(
            (value, k) => Math.abs(value - expected[k]) < 0.001,
          ),
        );
        await p.keyboard.press("Control+z");
        await checkNewSelection();
      }
    await drag(408, 250, 508, 250);
    const wide = await selectionRect();
    assert(
      wide.every(
        (n, i) => Math.abs(n - [192.5, 192.5, 507.5, 307.5][i]) < 0.001,
      ),
    );
    await p.keyboard.press("Control+z");
    await checkNewSelection();
    assert.deepEqual(await selectionRect(), original);
    await p.keyboard.down("Shift");
    await drag(193, 193, 130, 145);
    await p.keyboard.up("Shift");
    const scaled = await selectionRect();
    assert(
      Math.abs(
        (scaled[2] - scaled[0] - 12) / (scaled[3] - scaled[1] - 12) - 203 / 103,
      ) < 1e-6,
    );
    assert(
      scaled[0] < original[0] && Math.abs(scaled[2] - original[2]) < 0.001,
    );
    await p.mouse.move(scaled[0], scaled[1]);
    await p.mouse.down();
    await p.mouse.move(250, 260);
    await p.keyboard.press("Escape");
    await p.mouse.up();
    assert.deepEqual(await selectionRect(), scaled);
    await p.evaluate(() => zoom(2, 300, 250));
    const bottom = await p.evaluate(() => {
      const f = selectionFrame();
      return [f.cx * z + x, f.rect[3] * z + y];
    });
    await drag(...bottom, bottom[0], bottom[1] - 80);
    assert(Math.abs((await selectionRect())[3] - scaled[3] + 43) < 1);
    // Exercise the browser clipboard across two independently loaded boards.
    await p.keyboard.press("Control+d");
    await p.keyboard.press("Control+a");
    const source = await p.evaluate(() => snapshot());
    await p.keyboard.press("Control+c");
    const dest = await p.context().newPage();
    await dest.addInitScript(() => {
      window.acquireVsCodeApi = () => ({ postMessage() {} });
    });
    await dest.goto(p.url());
    await dest.evaluate(() => {
      x = 3500;
      y = -2400;
      zoom(0.7);
    });
    await dest.keyboard.press("Control+v");
    await dest.waitForFunction(() => items.length === 2, null, {
      timeout: 3000,
    });
    assert(
      await dest.evaluate(() => {
        const { cx, cy } = selectionFrame();
        return (
          selected.size === 2 &&
          tool === "select" &&
          Math.abs(cx * z + x - innerWidth / 2) < 1 &&
          Math.abs(cy * z + y - innerHeight / 2) < 80
        );
      }),
    );
    assert.deepEqual(
      await dest.evaluate(() =>
        items.map((s) => [s.color, s.matrix.slice(0, 4)]),
      ),
      JSON.parse(source).map((s) => [s.color, s.matrix.slice(0, 4)]),
    );
    await dest.keyboard.press("Control+v");
    await dest.waitForFunction(() => items.length === 4, null, {
      timeout: 3000,
    });
    await dest.keyboard.press("Control+z");
    assert.equal(await dest.evaluate(() => items.length), 2);
    await dest.keyboard.press("Control+x");
    assert.equal(await dest.evaluate(() => items.length), 0);
    await p.bringToFront();
    await p.keyboard.press("Control+v");
    await p.waitForFunction(() => items.length === 4, null, { timeout: 3000 });
    await p.keyboard.press("Control+z");
    assert.equal(await p.evaluate(() => snapshot()), source);
    assert.deepEqual(errors, []);
    console.log("PASS");
  } finally {
    await b.close();
  }
})();
