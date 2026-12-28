/** The time a picture takes while the map turns and moves, processor slowed 4 times. */
export default async function frameTime(page, name, out) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const [middle, slow] = await page.evaluate(async () => {
    const map = globalThis.__m;
    const [bearing, center, tilted, times] = [map.getBearing(), map.getCenter(), map.getPitch() > 0, []];
    for (let i = 0; i < 21; i++) {
      map.jumpTo({ bearing: bearing + (tilted ? i * 0.8 : 0), center: [center.lng + i * 0.0006, center.lat] });
      const from = performance.now();
      map.redraw();
      map.getCanvas().getContext("webgl2").finish();
      times.push(performance.now() - from);
      await new Promise(requestAnimationFrame);
    }
    map.jumpTo({ bearing, center });
    times.sort((a, b) => a - b);
    return [times[10], times[18]].map((t) => +t.toFixed(1));
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  console.log("FRAME", out, name, "middle", middle, "ms, slow", slow, "ms");
}
